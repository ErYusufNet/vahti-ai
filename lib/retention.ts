/**
 * Tietojen säilytysaika + automaattinen siivous (GDPR: säilytyksen rajoittaminen).
 *
 * Henkilötietoja sisältävät rivit, joiden säilytysaika (DATA_RETENTION_MONTHS,
 * oletus 24 kk) on täyttynyt, joko anonymisoidaan (OLETUS) tai poistetaan
 * (DATA_RETENTION_MODE=delete). Aika lasketaan olemassa olevista aikaleimoista,
 * ei erillisestä retentionUntil-kentästä — näin säilytysajan muutos koskee
 * heti myös vanhoja rivejä:
 *
 *   Appointment      alkaa < raja                (käynti itse on yli N kk sitten)
 *   Lead             updatedAt ja sonYhteysAika < raja, eikä tulevia/tuoreita käyntejä
 *   Konusma          updatedAt < raja            (viimeisin viesti)
 *   CallbackRequest  createdAt < raja
 *   Waitlist         createdAt < raja
 *
 * EI ajastettu oletuksena: ajo käynnistetään käsin (POST /api/admin/retention,
 * oletuksena dryRun) tai node-cronilla vain jos ENABLE_RETENTION_CRON=true.
 */
import { prisma } from "./prisma";
import { env } from "./env";

/** Anonymisoinnin korvausarvo nimille ja vapaatekstikentille. */
export const ANONYMIZED = "[POISTETTU]";

export type RetentionCounts = {
  appointments: number;
  leads: number;
  conversations: number;
  callbacks: number;
  waitlist: number;
};

export type RetentionResult = {
  mode: "anonymize" | "delete";
  dryRun: boolean;
  months: number;
  cutoff: string; // ISO
  klinikId: string | null; // null = kaikki klinikat (järjestelmäajo)
  counts: RetentionCounts;
};

export function retentionCutoff(months = env.dataRetentionMonths(), now = new Date()): Date {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months);
  return d;
}

/**
 * Ajaa säilytyssiivouksen. `klinikId` rajaa ajon yhteen klinikkaan (admin-käyttäjän
 * käsiajo); ilman sitä ajetaan kaikille (cron / CRON_SECRET). `dryRun` vain laskee.
 * Heittää, jos tietokanta ei ole käytettävissä — siivousta ei saa "ohittaa hiljaa".
 */
export async function runRetention(opts: {
  dryRun: boolean;
  klinikId?: string;
  mode?: "anonymize" | "delete";
  months?: number;
}): Promise<RetentionResult> {
  const months = opts.months ?? env.dataRetentionMonths();
  const mode = opts.mode ?? env.dataRetentionMode();
  const cutoff = retentionCutoff(months);
  const tenant = opts.klinikId ? { klinikId: opts.klinikId } : {};
  const notDone = { anonymizedAt: null };

  const where = {
    appointments: { ...tenant, ...notDone, alkaa: { lt: cutoff } },
    leads: {
      ...tenant,
      ...notDone,
      updatedAt: { lt: cutoff },
      OR: [{ sonYhteysAika: null }, { sonYhteysAika: { lt: cutoff } }],
      ajanvaraukset: { none: { alkaa: { gte: cutoff } } },
    },
    conversations: {
      ...notDone,
      updatedAt: { lt: cutoff },
      ...(opts.klinikId ? { lead: { klinikId: opts.klinikId } } : {}),
    },
    callbacks: { ...tenant, ...notDone, createdAt: { lt: cutoff } },
    waitlist: { ...tenant, ...notDone, createdAt: { lt: cutoff } },
  };

  const base = { mode, dryRun: opts.dryRun, months, cutoff: cutoff.toISOString(), klinikId: opts.klinikId ?? null };

  if (opts.dryRun) {
    const [appointments, leads, conversations, callbacks, waitlist] = await Promise.all([
      prisma.appointment.count({ where: where.appointments }),
      prisma.lead.count({ where: where.leads }),
      prisma.konusma.count({ where: where.conversations }),
      prisma.callbackRequest.count({ where: where.callbacks }),
      prisma.waitlist.count({ where: where.waitlist }),
    ]);
    return { ...base, counts: { appointments, leads, conversations, callbacks, waitlist } };
  }

  const counts = await prisma.$transaction(async (tx) => {
    if (mode === "delete") {
      // Keskustelut ensin (muuten liidin poisto veisi ne cascadella eikä niitä laskettaisi).
      const conversations = await tx.konusma.deleteMany({ where: where.conversations });
      const appointments = await tx.appointment.deleteMany({ where: where.appointments });
      const leads = await tx.lead.deleteMany({ where: where.leads });
      const callbacks = await tx.callbackRequest.deleteMany({ where: where.callbacks });
      const waitlist = await tx.waitlist.deleteMany({ where: where.waitlist });
      return {
        appointments: appointments.count,
        leads: leads.count,
        conversations: conversations.count,
        callbacks: callbacks.count,
        waitlist: waitlist.count,
      };
    }

    const anonymizedAt = new Date();
    const appointments = await tx.appointment.updateMany({
      where: where.appointments,
      data: { potilaanNimi: ANONYMIZED, puhelin: null, yhteystieto: null, anonymizedAt },
    });
    const leads = await tx.lead.updateMany({
      where: where.leads,
      data: { isim: ANONYMIZED, puhelin: null, email: null, anonymizedAt },
    });
    const conversations = await tx.konusma.updateMany({
      where: where.conversations,
      data: { mesajlar: [], anonymizedAt },
    });
    const callbacks = await tx.callbackRequest.updateMany({
      where: where.callbacks,
      data: { nimi: ANONYMIZED, email: null, puhelin: null, aihe: null, viesti: ANONYMIZED, anonymizedAt },
    });
    // Tila pois "odottaa"-tilasta, ettei nimetöntä jonottajaa tarjota vapautuvaan aikaan.
    const waitlist = await tx.waitlist.updateMany({
      where: where.waitlist,
      data: { potilaanNimi: ANONYMIZED, yhteystieto: null, toive: null, tila: "poistettu", anonymizedAt },
    });
    return {
      appointments: appointments.count,
      leads: leads.count,
      conversations: conversations.count,
      callbacks: callbacks.count,
      waitlist: waitlist.count,
    };
  });

  return { ...base, counts };
}
