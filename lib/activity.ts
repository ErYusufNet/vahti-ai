/**
 * Randevu bildirim sistemi GÖREV B/C — yhtenäinen, DB-pohjainen
 * aktiviteettivirta: uudet ajanvaraukset (Appointment), uudet liidit (Lead)
 * ja kaçırılan çağrı/yhteydenottopyynnöt (CallbackRequest — lähin oikea
 * vastine "kaçırılan çağrı"-tapahtumalle, koska erillistä puhelulokitaulua
 * ei vielä ole tietokannassa, ks. lib/mock/data.ts:n `calls`).
 *
 * Käytetään sekä Yleiskatsauksen "Viimeisimmät tapahtumat" -korttiin että
 * Puhelut-/Liidiputki-sivujen pollattavaan reaaliaikaiswidgetiin
 * (components/dashboard/LiveActivityFeed.tsx).
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { activity as MOCK_ACTIVITY } from "@/lib/mock/data";
import { formatFiDateTime } from "@/lib/format";
import { currentKlinikId } from "@/lib/authz";

export type ActivityType = "appointment" | "lead" | "missed_call";

export type ActivityRow = {
  id: string;
  tip: ActivityType;
  aika: string; // ISO
  kuka: string;
  mita: string;
};

function lahdeLabel(lahde: string): string {
  switch (lahde) {
    case "voice":
      return "Tekoäly (puhelu)";
    case "whatsapp":
      return "Tekoäly (WhatsApp)";
    case "manual":
      return "Käsin lisätty";
    default:
      return "Tekoäly";
  }
}

function kanavaLabel(kanal: string): string {
  switch (kanal) {
    case "whatsapp":
      return "WhatsApp";
    case "voice":
      return "Puhelu";
    case "webchat":
      return "Verkkosivun chat";
    case "instagram":
      return "Instagram";
    default:
      return kanal;
  }
}

export async function listRecentActivity(opts?: {
  types?: ActivityType[];
  limit?: number;
  /** Vain ylläpidon kautta (lib/admin-access.ts, pääsy kirjataan). Oletus: käyttäjän oma klinikka. */
  klinikId?: string;
}): Promise<{ rows: ActivityRow[]; backend: "db" | "mock" }> {
  const limit = opts?.limit ?? 20;
  const want = opts?.types;
  const wants = (t: ActivityType) => !want || want.includes(t);

  if (await isDbAvailable()) {
    const rows = await withDb<ActivityRow[]>(
      async (db) => {
        // Vain kirjautuneen käyttäjän oma klinikka (monivuokralaisuus).
        const klinikId = opts?.klinikId ?? (await currentKlinikId());
        if (!klinikId) return [];
        const klinik = { id: klinikId };

        const [appointments, leads, callbacks] = await Promise.all([
          wants("appointment")
            ? db.appointment.findMany({
                where: { klinikId: klinik.id },
                orderBy: { createdAt: "desc" },
                take: limit,
              })
            : Promise.resolve([]),
          wants("lead")
            ? db.lead.findMany({
                where: { klinikId: klinik.id },
                orderBy: { createdAt: "desc" },
                take: limit,
              })
            : Promise.resolve([]),
          wants("missed_call")
            ? db.callbackRequest.findMany({
                where: { klinikId: klinik.id },
                orderBy: { createdAt: "desc" },
                take: limit,
              })
            : Promise.resolve([]),
        ]);

        const merged: ActivityRow[] = [
          ...appointments.map((a) => ({
            id: `appt_${a.id}`,
            tip: "appointment" as const,
            aika: a.createdAt.toISOString(),
            kuka: lahdeLabel(a.lahde),
            mita: `Uusi ajanvaraus: ${a.potilaanNimi}, ${a.palvelu} — ${formatFiDateTime(a.alkaa)}`,
          })),
          ...leads.map((l) => ({
            id: `lead_${l.id}`,
            tip: "lead" as const,
            aika: l.createdAt.toISOString(),
            kuka: kanavaLabel(l.kaynakKanal),
            mita: `Uusi liidi: ${l.isim ?? "Tuntematon"}${l.puhelin ? ` (${l.puhelin})` : ""}`,
          })),
          ...callbacks.map((c) => ({
            id: `cb_${c.id}`,
            tip: "missed_call" as const,
            aika: c.createdAt.toISOString(),
            kuka: c.tapa === "aani" ? "Vastaamaton puhelu" : "Yhteydenottopyyntö",
            mita: `${c.nimi}${c.aihe ? ` — ${c.aihe}` : ""}`,
          })),
        ];

        return merged.sort((a, b) => b.aika.localeCompare(a.aika)).slice(0, limit);
      },
      [],
      "listRecentActivity",
    );
    return { rows, backend: "db" };
  }

  // Ei DB:tä — näytetään mock-aktiviteetti sellaisenaan (tyyppisuodatusta ei
  // tehdä, koska mock-datalla ei ole erillistä `tip`-kenttää).
  return {
    rows: MOCK_ACTIVITY.slice(0, limit).map((a) => ({
      id: a.id,
      tip: "lead",
      aika: a.aika,
      kuka: a.kuka,
      mita: a.mita,
    })),
    backend: "mock",
  };
}
