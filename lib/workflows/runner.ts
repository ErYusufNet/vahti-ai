/**
 * Görev 8 — työnkulun suoritin.
 *
 * `runWorkflow(id, { dryRun })`:
 *  - DB käytettävissä → hakee ehdot täyttävät liidit/ajanvaraukset ja
 *    lähettää viestin WhatsAppilla (jos numero + avain), muuten kirjaa lokin.
 *  - Ei DB:tä → simuloi mock-datalla (aina "dry run", sent = 0).
 *  - Kirjaa ajon WorkflowRun-tauluun (jos DB).
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppText } from "@/lib/integrations/whatsapp";
import { getWorkflowDef, messageFor } from "./definitions";
import { isContactOptedOut, isMarketingWorkflow, optedOutPhoneKeys } from "@/lib/compliance";
import {
  runArvostelut,
  runEsivalmistelu,
  runJalkihoito,
  runKontrollikutsu,
  type FlowOpts,
  type FlowResult,
} from "./care-flows";
import { mockCareTemplates, pickTemplate } from "@/lib/care-templates";

/** Görev 2 — hoitopolun avustajat (lib/workflows/care-flows.ts). */
const CARE_FLOWS: Record<string, (o: FlowOpts) => Promise<FlowResult>> = {
  esivalmistelu: runEsivalmistelu,
  jalkihoito: runJalkihoito,
  arvostelut: runArvostelut,
  kontrollikutsu: runKontrollikutsu,
};
import {
  leads as MOCK_LEADS,
  conversations as MOCK_CONVS,
} from "@/lib/mock/data";

export type WorkflowRunResult = {
  workflowId: string;
  workflowNimi: string;
  dryRun: boolean;
  backend: "db" | "mock";
  matched: { kohde: string; syy: string; kanava: string; toimitus?: string }[];
  sent: number;
  note?: string;
};

const FOUR_HOURS = 4 * 3600_000;
const SIXTY_DAYS = 60 * 24 * 3600_000;
const ONE_DAY = 24 * 3600_000;
const SPEED_TO_LEAD_LIMIT_SEC = 60;

/**
 * GÖREV A — Pikavastaus-simulaatio: deterministinen "soittoviive" (12–58 s)
 * liidin id:stä, jotta sama liidi näyttää aina saman arvon. Ei Twilio-kutsua.
 */
function simulatedCallDelaySec(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 12 + (h % (SPEED_TO_LEAD_LIMIT_SEC - 14));
}
const speedToLeadReason = (id: string) =>
  `Soitettu ${simulatedCallDelaySec(id)} s kuluttua (< ${SPEED_TO_LEAD_LIMIT_SEC} s) — simulaatio`;

export async function runWorkflow(
  id: string,
  /** klinikId: rajaa ajon yhteen klinikkaan (käsiajo dashboardista). Ilman = kaikki (cron). */
  opts: { dryRun?: boolean; klinikId?: string } = {},
): Promise<WorkflowRunResult> {
  const def = getWorkflowDef(id);
  if (!def) {
    return {
      workflowId: id,
      workflowNimi: id,
      dryRun: true,
      backend: "mock",
      matched: [],
      sent: 0,
      note: "Tuntematon työnkulku",
    };
  }

  const dryRun = opts.dryRun ?? false;

  if (!(await isDbAvailable())) {
    return simulateWithMock(def.id, def.nimi);
  }

  const tenant = opts.klinikId ? { klinikId: opts.klinikId } : {};
  // Uyum: optOut-liideille ei koskaan mitään automaattista; kampanjat vain luvan antaneille.
  const optedOut = await optedOutPhoneKeys(opts.klinikId);
  const leadGate = {
    optOut: false,
    ...(isMarketingWorkflow(def.id) ? { marketingConsent: true } : {}),
  };
  const now = Date.now();
  const matched: WorkflowRunResult["matched"] = [];
  let sent = 0;

  if (def.id === "ensikontaktisoitto") {
    // Vain loki: uudet liidit viimeisen vuorokauden ajalta, ei oikeaa puhelua.
    const rows = await prisma.lead.findMany({
      where: { ...tenant, ...leadGate, pipelineAsamasi: "uusi", createdAt: { gte: new Date(now - ONE_DAY) } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    for (const lead of rows) {
      matched.push({ kohde: lead.isim ?? lead.id, syy: speedToLeadReason(lead.id), kanava: "simulaatio" });
    }
  } else if (def.id === "kuuma-seuranta") {
    const rows = await prisma.lead.findMany({
      where: {
        ...tenant,
        ...leadGate,
        pipelineAsamasi: { in: ["kuuma", "arviointi"] },
        OR: [
          { sonYhteysAika: null },
          { sonYhteysAika: { lt: new Date(now - FOUR_HOURS) } },
        ],
      },
      take: 100,
    });
    for (const lead of rows) {
      const syy = "Vaihe kuuma/arviointi, ei kontaktia 4 h";
      const kanava = lead.puhelin ? "whatsapp" : "loki";
      let toimitus: string | undefined;
      if (!dryRun && lead.puhelin) {
        const r = await sendWhatsAppText(
          lead.puhelin,
          messageFor(def.id, (lead.dil as "fi" | "en") ?? "fi", {
            nimi: lead.isim ?? undefined,
          }),
        );
        toimitus = r.mode;
        if (r.mode === "live") sent++;
      }
      matched.push({ kohde: lead.isim ?? lead.id, syy, kanava, toimitus });
    }
  } else if (def.id === "ajanvaraus-muistutus") {
    const rows = await prisma.appointment.findMany({
      where: {
        ...tenant,
        muistutettu: false,
        alkaa: { gte: new Date(now), lte: new Date(now + 24 * 3600_000) },
        // Peruttuja aikoja ei muistuteta; kieltäytyneen liidin aikoja ei muistuteta.
        tila: { in: ["varattu", "jonosta", "odottaa"] },
        OR: [{ leadId: null }, { lead: { optOut: false } }],
      },
      take: 100,
    });
    for (const appt of rows) {
      if (isContactOptedOut(appt.yhteystieto ?? appt.puhelin, optedOut)) continue;
      const kanava = appt.yhteystieto?.includes("@") ? "sähköposti" : appt.yhteystieto ? "whatsapp" : "loki";
      let toimitus: string | undefined;
      if (!dryRun && appt.yhteystieto && !appt.yhteystieto.includes("@")) {
        const r = await sendWhatsAppText(
          appt.yhteystieto,
          messageFor(def.id, "fi", {
            palvelu: appt.palvelu,
            aika: appt.alkaa.toLocaleString("fi-FI"),
          }),
        );
        toimitus = r.mode;
        if (r.mode === "live") sent++;
      }
      if (!dryRun) {
        await prisma.appointment.update({
          where: { id: appt.id },
          data: { muistutettu: true },
        });
      }
      matched.push({
        kohde: `${appt.potilaanNimi} — ${appt.palvelu}`,
        syy: "Aika < 24 h",
        kanava,
        toimitus,
      });
    }
  } else if (def.id === "reaktivointi") {
    const rows = await prisma.lead.findMany({
      where: {
        ...tenant,
        ...leadGate,
        pipelineAsamasi: { not: "ajanvaraus" },
        sonYhteysAika: { lt: new Date(now - SIXTY_DAYS) },
      },
      take: 100,
    });
    for (const lead of rows) {
      const kanava = lead.puhelin ? "whatsapp" : "loki";
      let toimitus: string | undefined;
      if (!dryRun && lead.puhelin) {
        const r = await sendWhatsAppText(
          lead.puhelin,
          messageFor(def.id, (lead.dil as "fi" | "en") ?? "fi", {
            nimi: lead.isim ?? undefined,
          }),
        );
        toimitus = r.mode;
        if (r.mode === "live") sent++;
      }
      matched.push({ kohde: lead.isim ?? lead.id, syy: "60 pv ilman kontaktia", kanava, toimitus });
    }
  } else if (CARE_FLOWS[def.id]) {
    const r = await CARE_FLOWS[def.id]({ dryRun, klinikId: opts.klinikId, optedOut });
    matched.push(...r.matched);
    sent += r.sent;
  }

  // Loki
  await withDb(
    (db) =>
      db.workflowRun.create({
        data: {
          workflowId: def.id,
          dryRun,
          matched: matched.length,
          sent,
          detail: { matched } as unknown as object,
        },
      }),
    undefined,
    "workflowRun-log",
  );

  return {
    workflowId: def.id,
    workflowNimi: def.nimi,
    dryRun,
    backend: "db",
    matched,
    sent,
    note:
      def.id === "ensikontaktisoitto"
        ? "Pikavastaus on toistaiseksi simulaatio — oikeita puheluita ei soitettu (ei Twilio-kutsua)."
        : sent === 0 && !dryRun
        ? "Ei lähetettyjä viestejä (ei WhatsApp-avainta tai ei numeroita) — muuten toiminto suoritettu."
        : undefined,
  };
}

/** Ilman DB:tä: simulaatio mock-datasta. */
function simulateWithMock(id: string, nimi: string): WorkflowRunResult {
  let matched: WorkflowRunResult["matched"] = [];
  if (id === "ensikontaktisoitto") {
    matched = MOCK_LEADS.filter((l) => l.pipelineAsamasi === "uusi").map((l) => ({
      kohde: l.isim,
      syy: speedToLeadReason(l.id),
      kanava: "simulaatio",
    }));
  } else if (id === "kuuma-seuranta") {
    matched = MOCK_LEADS.filter((l) =>
      ["kuuma", "arviointi"].includes(l.pipelineAsamasi),
    ).map((l) => ({
      kohde: l.isim,
      syy: "Vaihe kuuma/arviointi",
      kanava: "simulaatio",
    }));
  } else if (id === "ajanvaraus-muistutus") {
    matched = MOCK_LEADS.filter((l) => l.pipelineAsamasi === "ajanvaraus").map((l) => ({
      kohde: l.isim,
      syy: "Tuleva aika",
      kanava: "simulaatio",
    }));
  } else if (id === "reaktivointi") {
    matched = MOCK_CONVS.slice(0, 2).map((c) => ({
      kohde: c.isim,
      syy: "Hiljainen liidi, markkinointilupa (simulaatio)",
      kanava: "simulaatio",
    }));
  } else if (id === "esivalmistelu" || id === "jalkihoito") {
    // Näyttää, mikä HYVÄKSYTTY ohje valittaisiin kunkin liidin palvelulle.
    const tpls = mockCareTemplates();
    matched = MOCK_LEADS.filter((l) => l.pipelineAsamasi === "ajanvaraus").map((l) => {
      const tpl = pickTemplate(tpls, id, l.palvelu);
      return {
        kohde: `${l.isim} — ${l.palvelu}`,
        syy: tpl
          ? id === "esivalmistelu"
            ? "Vaihe d1 + valmiuskysymys (simulaatio)"
            : "Jälkihoito, päivä 1 (simulaatio)"
          : "Ei hyväksyttyä ohjetta — ei lähetettäisi",
        kanava: "simulaatio",
      };
    });
  } else if (id === "arvostelut") {
    matched = MOCK_LEADS.filter((l) => l.pipelineAsamasi === "ajanvaraus").map((l) => ({
      kohde: l.isim,
      syy: "Käynti päättynyt — kysymys + sama arvostelulinkki kaikille (simulaatio)",
      kanava: "simulaatio",
    }));
  } else if (id === "kontrollikutsu") {
    matched = MOCK_LEADS.filter((l) => l.pipelineAsamasi === "hoivaus").map((l) => ({
      kohde: l.isim,
      syy: "Viimeisestä käynnistä > 12 kk, markkinointilupa (simulaatio)",
      kanava: "simulaatio",
    }));
  }
  return {
    workflowId: id,
    workflowNimi: nimi,
    dryRun: true,
    backend: "mock",
    matched,
    sent: 0,
    note: "Tietokantaa ei ole — simulaatio mock-datalla. Aseta DATABASE_URL ja aja `npm run db:push`.",
  };
}
