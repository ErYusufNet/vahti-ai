/**
 * Görev 2 — potilaan hoitopolun avustajat (tietokantatila):
 *   esivalmistelu · jalkihoito · arvostelut · kontrollikutsu
 *
 * Yhteiset säännöt:
 *  - Kieltäytynyt (optOut / STOP) ei saa mitään (lib/compliance.ts).
 *  - Kampanjat (arvostelut, kontrollikutsu) vain marketingConsent=true -liideille.
 *  - Hoito-ohjeet vain klinikan HYVÄKSYMISTÄ pohjista (lib/care-templates.ts).
 *  - Oikea lähetys vain, jos WhatsApp tai Twilio on konfiguroitu; muuten loki
 *    (lib/notify/patient-message.ts). dryRun: ei lähetystä eikä tilamuutoksia.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { messageFor } from "./definitions";
import { isContactOptedOut } from "@/lib/compliance";
import {
  careTemplatesByClinic,
  DEFAULT_AFTERCARE_DAYS,
  pickTemplate,
  type CareTemplate,
} from "@/lib/care-templates";
import { patientChannel, sendPatientMessage } from "@/lib/notify/patient-message";
import { formatFiDateTime } from "@/lib/format";
import { toHelsinki, todayInHelsinki } from "@/lib/schedule/time";

export type FlowMatch = { kohde: string; syy: string; kanava: string; toimitus?: string };
export type FlowResult = { matched: FlowMatch[]; sent: number };
export type FlowOpts = { dryRun: boolean; klinikId?: string; optedOut: Set<string>; now?: Date };

const DAY = 24 * 3600_000;
/** Toteutuneeksi katsottavat käynnit (ei peruttuja). */
export const VISITED_STATES = ["varattu", "jonosta"];
/** Kontrollikäynniksi tulkittava palvelu. */
export const CONTROL_RE = /(kontrolli|jälkitarkastus|jalkitarkastus|follow[- ]?up|control|check[- ]?up)/i;

/** Päivien erotus kahden YYYY-MM-DD-päivän välillä (b − a). */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

const hourInHelsinki = (d: Date) => Number(toHelsinki(d).time.slice(0, 2));

/** Esivalmistelun vaihe, joka on nyt lähettämättä: 7 pv, 2 pv, 1 pv ennen tai käyntipäivän aamu. */
export function prepStepDue(alkaa: Date, now: Date, sent: string[]): "d7" | "d2" | "d1" | "aamu" | null {
  const diff = dayDiff(todayInHelsinki(now), toHelsinki(alkaa).date);
  const step =
    diff === 7 ? "d7" : diff === 2 ? "d2" : diff === 1 ? "d1" : diff === 0 && hourInHelsinki(now) >= 7 && now < alkaa ? "aamu" : null;
  return step && !sent.includes(step) ? step : null;
}

/** Jälkihoidon vaihe: hoitoa seuraava päivä + kriittiset toipumispäivät ("p<n>"). */
export function aftercareStepDue(alkaa: Date, now: Date, days: number[], sent: string[]): string | null {
  const diff = dayDiff(toHelsinki(alkaa).date, todayInHelsinki(now));
  const all = new Set([1, ...days]);
  const step = all.has(diff) ? `p${diff}` : null;
  return step && !sent.includes(step) ? step : null;
}

/** Arvostelukysymys: samana päivänä (käynnin päätyttyä + 1 h) tai seuraavana päivänä klo 10 jälkeen. */
export function reviewDue(alkaa: Date, kestoMin: number, now: Date, timing: string): boolean {
  const end = alkaa.getTime() + kestoMin * 60_000;
  if (now.getTime() < end + 3600_000) return false;
  const diff = dayDiff(toHelsinki(alkaa).date, todayInHelsinki(now));
  if (timing === "next_day") return diff === 1 && hourInHelsinki(now) >= 10;
  return diff === 0;
}

type ApptWithLead = Prisma.AppointmentGetPayload<{
  include: { lead: true; klinik: { select: { googleReviewUrl: true; arvosteluAjoitus: true } } };
}>;

function recipient(a: ApptWithLead): string | null {
  if (a.puhelin) return a.puhelin;
  if (a.yhteystieto && !a.yhteystieto.includes("@")) return a.yhteystieto;
  return a.lead?.puhelin ?? null;
}

const langOf = (a: { lead: { dil: string } | null }): "fi" | "en" => (a.lead?.dil === "en" ? "en" : "fi");

/** Yhteinen lähetys: kanava + toimitustila. */
async function deliver(to: string | null, body: string, dryRun: boolean): Promise<{ kanava: string; toimitus?: string; live: boolean }> {
  if (!to) return { kanava: "loki", live: false };
  const kanava = patientChannel();
  if (dryRun) return { kanava, live: false };
  const d = await sendPatientMessage(to, body);
  return { kanava, toimitus: d, live: d === "whatsapp" || d === "sms" };
}

function blockedReason(a: ApptWithLead, optedOut: Set<string>, marketing: boolean): string | null {
  if (a.lead?.optOut || isContactOptedOut(recipient(a), optedOut)) return "optOut";
  if (marketing && !a.lead?.marketingConsent) return "ei markkinointilupaa";
  return null;
}

async function templatesFor(klinikId: string, cache: Map<string, CareTemplate[]> | null): Promise<CareTemplate[]> {
  return cache?.get(klinikId) ?? [];
}

// --- Esivalmistelu ---------------------------------------------------------
export async function runEsivalmistelu(o: FlowOpts): Promise<FlowResult> {
  const now = o.now ?? new Date();
  const tenant = o.klinikId ? { klinikId: o.klinikId } : {};
  const rows = await prisma.appointment.findMany({
    where: {
      ...tenant,
      tila: { in: [...VISITED_STATES, "odottaa"] },
      alkaa: { gte: now, lte: new Date(now.getTime() + 8 * DAY) },
    },
    include: { lead: true, klinik: { select: { googleReviewUrl: true, arvosteluAjoitus: true } } },
    orderBy: { alkaa: "asc" },
    take: 300,
  });
  const templates = await careTemplatesByClinic();
  const matched: FlowMatch[] = [];
  let sent = 0;

  for (const a of rows) {
    const step = prepStepDue(a.alkaa, now, a.esivalmisteluLahetetty);
    if (!step) continue;
    const kohde = `${a.potilaanNimi} — ${a.palvelu}`;
    const blocked = blockedReason(a, o.optedOut, false);
    if (blocked) {
      matched.push({ kohde, syy: `Ohitettu (${blocked})`, kanava: "—" });
      continue;
    }
    const tpl = pickTemplate(await templatesFor(a.klinikId, templates), "esivalmistelu", a.palvelu);
    if (!tpl) {
      matched.push({ kohde, syy: `Vaihe ${step}: ei hyväksyttyä valmisteluohjetta — ei lähetetty`, kanava: "—" });
      continue;
    }
    const body = messageFor("esivalmistelu", langOf(a), {
      nimi: a.potilaanNimi.split(" ")[0],
      palvelu: a.palvelu,
      aika: formatFiDateTime(a.alkaa),
      ohje: tpl.ohje,
      vaihe: step,
    });
    const d = await deliver(recipient(a), body, o.dryRun);
    if (d.live) sent++;
    if (!o.dryRun) {
      await prisma.appointment.update({
        where: { id: a.id },
        data: {
          esivalmisteluLahetetty: { push: step },
          ...(step === "d1" ? { valmiusKysyttyAt: now } : {}),
        },
      });
    }
    matched.push({ kohde, syy: `Vaihe ${step}${step === "d1" ? " + valmiuskysymys" : ""}`, kanava: d.kanava, toimitus: d.toimitus });
  }
  return { matched, sent };
}

// --- Jälkihoito ------------------------------------------------------------
export async function runJalkihoito(o: FlowOpts): Promise<FlowResult> {
  const now = o.now ?? new Date();
  const tenant = o.klinikId ? { klinikId: o.klinikId } : {};
  const include = { lead: true, klinik: { select: { googleReviewUrl: true, arvosteluAjoitus: true } } } as const;
  const templates = await careTemplatesByClinic();
  const matched: FlowMatch[] = [];
  let sent = 0;

  // 1) Hoitoa seuraava päivä + kriittiset toipumispäivät (enintään 60 pv taaksepäin).
  const past = await prisma.appointment.findMany({
    where: { ...tenant, tila: { in: VISITED_STATES }, alkaa: { gte: new Date(now.getTime() - 61 * DAY), lt: now } },
    include,
    take: 500,
  });
  for (const a of past) {
    if (CONTROL_RE.test(a.palvelu)) continue; // kontrollikäynti ei itsessään ole hoito
    const tpl = pickTemplate(await templatesFor(a.klinikId, templates), "jalkihoito", a.palvelu);
    if (!tpl) continue; // vain palvelut, joille klinikka on hyväksynyt jälkihoito-ohjeen
    const days = tpl.paivat.length ? tpl.paivat : DEFAULT_AFTERCARE_DAYS;
    const step = aftercareStepDue(a.alkaa, now, days, a.jalkihoitoLahetetty);
    if (!step) continue;
    const kohde = `${a.potilaanNimi} — ${a.palvelu}`;
    const blocked = blockedReason(a, o.optedOut, false);
    if (blocked) {
      matched.push({ kohde, syy: `Ohitettu (${blocked})`, kanava: "—" });
      continue;
    }
    const body = messageFor("jalkihoito", langOf(a), {
      nimi: a.potilaanNimi.split(" ")[0],
      palvelu: a.palvelu,
      ohje: tpl.ohje,
      vaihe: step,
    });
    const d = await deliver(recipient(a), body, o.dryRun);
    if (d.live) sent++;
    if (!o.dryRun) {
      await prisma.appointment.update({
        where: { id: a.id },
        data: { jalkihoitoLahetetty: { push: step }, jalkihoitoViimeksiAt: now },
      });
    }
    matched.push({ kohde, syy: `Jälkihoito, päivä ${step.slice(1)}`, kanava: d.kanava, toimitus: d.toimitus });
  }

  // 2) Kontrollikäynti huomenna → muistutus edellisen hoidon jälkihoito-ohjeella.
  const tomorrow = todayInHelsinki(new Date(now.getTime() + DAY));
  const controls = await prisma.appointment.findMany({
    where: { ...tenant, tila: { in: [...VISITED_STATES, "odottaa"] }, alkaa: { gte: now, lte: new Date(now.getTime() + 2 * DAY) } },
    include,
    take: 200,
  });
  for (const c of controls) {
    if (!CONTROL_RE.test(c.palvelu) || toHelsinki(c.alkaa).date !== tomorrow) continue;
    if (c.jalkihoitoLahetetty.includes("kontrolli")) continue;
    const kohde = `${c.potilaanNimi} — ${c.palvelu}`;
    const blocked = blockedReason(c, o.optedOut, false);
    if (blocked) {
      matched.push({ kohde, syy: `Ohitettu (${blocked})`, kanava: "—" });
      continue;
    }
    // Edellinen hoito samalle potilaalle (liidi tai nimi), jotta ohje vastaa hoitoa.
    const prev = past
      .filter((p) => p.klinikId === c.klinikId && !CONTROL_RE.test(p.palvelu))
      .filter((p) => (c.leadId ? p.leadId === c.leadId : p.potilaanNimi === c.potilaanNimi))
      .sort((x, y) => y.alkaa.getTime() - x.alkaa.getTime())[0];
    const list = await templatesFor(c.klinikId, templates);
    const tpl = pickTemplate(list, "jalkihoito", prev?.palvelu ?? c.palvelu);
    if (!tpl) {
      matched.push({ kohde, syy: "Kontrolli huomenna: ei hyväksyttyä jälkihoito-ohjetta — ei lähetetty", kanava: "—" });
      continue;
    }
    const body = messageFor("jalkihoito", langOf(c), {
      nimi: c.potilaanNimi.split(" ")[0],
      palvelu: prev?.palvelu ?? c.palvelu,
      aika: formatFiDateTime(c.alkaa),
      ohje: tpl.ohje,
      vaihe: "kontrolli",
    });
    const d = await deliver(recipient(c), body, o.dryRun);
    if (d.live) sent++;
    if (!o.dryRun) {
      await prisma.appointment.update({
        where: { id: c.id },
        data: { jalkihoitoLahetetty: { push: "kontrolli" }, jalkihoitoViimeksiAt: now },
      });
    }
    matched.push({ kohde, syy: "Kontrollikäynti huomenna", kanava: d.kanava, toimitus: d.toimitus });
  }
  return { matched, sent };
}

// --- Arvostelut ------------------------------------------------------------
export async function runArvostelut(o: FlowOpts): Promise<FlowResult> {
  const now = o.now ?? new Date();
  const tenant = o.klinikId ? { klinikId: o.klinikId } : {};
  const rows = await prisma.appointment.findMany({
    where: {
      ...tenant,
      tila: { in: VISITED_STATES },
      arvosteluKysyttyAt: null,
      alkaa: { gte: new Date(now.getTime() - 2 * DAY), lt: now },
    },
    include: { lead: true, klinik: { select: { googleReviewUrl: true, arvosteluAjoitus: true } } },
    take: 300,
  });
  const matched: FlowMatch[] = [];
  let sent = 0;
  for (const a of rows) {
    if (!reviewDue(a.alkaa, a.kestoMin, now, a.klinik.arvosteluAjoitus)) continue;
    const kohde = `${a.potilaanNimi} — ${a.palvelu}`;
    const blocked = blockedReason(a, o.optedOut, true);
    if (blocked) {
      matched.push({ kohde, syy: `Ohitettu (${blocked})`, kanava: "—" });
      continue;
    }
    if (!a.klinik.googleReviewUrl) {
      matched.push({ kohde, syy: "Google-arvostelulinkki puuttuu (Asetukset) — ei lähetetty", kanava: "—" });
      continue;
    }
    // Sama linkki kaikille — ei suodatusta tyytyväisyyden mukaan, ei lahjoja/alennuksia.
    const body = messageFor("arvostelut", langOf(a), {
      nimi: a.potilaanNimi.split(" ")[0],
      linkki: a.klinik.googleReviewUrl,
    });
    const d = await deliver(recipient(a), body, o.dryRun);
    if (d.live) sent++;
    if (!o.dryRun) {
      await prisma.appointment.update({ where: { id: a.id }, data: { arvosteluKysyttyAt: now } });
    }
    matched.push({ kohde, syy: "Käynti päättynyt — tyytyväisyyskysymys + arvostelulinkki", kanava: d.kanava, toimitus: d.toimitus });
  }
  return { matched, sent };
}

// --- Kontrollikutsu (recall) -----------------------------------------------
export async function runKontrollikutsu(o: FlowOpts): Promise<FlowResult> {
  const now = o.now ?? new Date();
  const tenant = o.klinikId ? { klinikId: o.klinikId } : {};
  const leads = await prisma.lead.findMany({
    where: {
      ...tenant,
      optOut: false,
      marketingConsent: true,
      anonymizedAt: null,
      puhelin: { not: null },
    },
    include: {
      klinik: { select: { kontrollikutsuKk: true } },
      ajanvaraukset: { select: { alkaa: true, tila: true }, orderBy: { alkaa: "desc" }, take: 20 },
    },
    take: 500,
  });
  const matched: FlowMatch[] = [];
  let sent = 0;
  for (const l of leads) {
    const months = Math.max(1, l.klinik.kontrollikutsuKk);
    const cutoff = new Date(now);
    cutoff.setMonth(cutoff.getMonth() - months);
    const visits = l.ajanvaraukset.filter((a) => VISITED_STATES.includes(a.tila) || a.tila === "odottaa");
    if (visits.some((a) => a.alkaa >= now)) continue; // tuleva aika jo varattu
    const last = visits.find((a) => a.alkaa < now && VISITED_STATES.includes(a.tila));
    if (!last || last.alkaa > cutoff) continue;
    if (l.kontrollikutsuAt && l.kontrollikutsuAt > cutoff) continue; // kutsuttu jo tällä jaksolla
    if (isContactOptedOut(l.puhelin, o.optedOut)) continue;

    const body = messageFor("kontrollikutsu", l.dil === "en" ? "en" : "fi", {
      nimi: l.isim?.split(" ")[0],
      kk: months,
    });
    const d = await deliver(l.puhelin, body, o.dryRun);
    if (d.live) sent++;
    if (!o.dryRun) await prisma.lead.update({ where: { id: l.id }, data: { kontrollikutsuAt: now } });
    matched.push({
      kohde: l.isim ?? l.id,
      syy: `Viimeinen käynti ${toHelsinki(last.alkaa).date} (> ${months} kk)`,
      kanava: d.kanava,
      toimitus: d.toimitus,
    });
  }
  return { matched, sent };
}
