/**
 * Görev 8 — node-cron-ajastin. Rekisteröidään kerran palvelimen käynnistyessä
 * (instrumentation.ts). Ajaa aktiiviset työnkulut aikataulun mukaan.
 */
import cron, { type ScheduledTask } from "node-cron";
import { WORKFLOW_DEFS } from "./definitions";
import { runWorkflow } from "./runner";
import { env } from "../env";
import { runRetention } from "../retention";
import { writeAudit } from "../audit";

/** Säilytysajo joka yö klo 3.30 (Helsinki), kun ENABLE_RETENTION_CRON=true. */
const RETENTION_CRON = "30 3 * * *";

let started = false;
const tasks: ScheduledTask[] = [];

export function startScheduler(): void {
  if (started) return;
  started = true;

  for (const def of WORKFLOW_DEFS) {
    if (!def.aktiivinen) {
      console.log(`[cron] "${def.nimi}" on luonnos — ei aikataulutettu.`);
      continue;
    }
    if (!cron.validate(def.cron)) {
      console.warn(`[cron] virheellinen aikataulu työnkululle ${def.id}: ${def.cron}`);
      continue;
    }
    const task = cron.schedule(
      def.cron,
      async () => {
        try {
          const res = await runWorkflow(def.id, { dryRun: false });
          console.log(
            `[cron] ${def.nimi}: ${res.matched.length} osumaa, ${res.sent} lähetetty (${res.backend}).`,
          );
        } catch (err) {
          console.error(`[cron] ${def.nimi} epäonnistui:`, err);
        }
      },
      { timezone: "Europe/Helsinki" },
    );
    tasks.push(task);
    console.log(`[cron] aikataulutettu "${def.nimi}" (${def.cron}).`);
  }

  // Tietojen säilytys: EI oletuksena päällä — vain jos ENABLE_RETENTION_CRON=true (tuotanto).
  if (env.retentionCronEnabled()) {
    tasks.push(
      cron.schedule(
        RETENTION_CRON,
        async () => {
          try {
            const res = await runRetention({ dryRun: false });
            await writeAudit({ action: "retention.run", entity: "system", klinikId: null, userId: null, userEmail: "cron", detail: res });
            console.log(`[cron] säilytysajo (${res.mode}, ${res.months} kk):`, res.counts);
          } catch (err) {
            console.error("[cron] säilytysajo epäonnistui:", err);
          }
        },
        { timezone: "Europe/Helsinki" },
      ),
    );
    console.log(`[cron] säilytysajo aikataulutettu (${RETENTION_CRON}).`);
  } else {
    console.log("[cron] säilytysajo ei käytössä (ENABLE_RETENTION_CRON != true).");
  }
}

export function stopScheduler(): void {
  tasks.forEach((t) => t.stop());
  tasks.length = 0;
  started = false;
}
