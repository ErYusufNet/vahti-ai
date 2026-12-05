/**
 * GÖREV D — kalenteri + jonotuslista, sama DB/mock-kaksoistila kuin
 * lib/activity.ts:ssä. Ilman tietokantaa palautetaan mock-data ja peruutus
 * simuloidaan selaimessa (lib/waitlist-match.ts `simulateCancelAndFill`).
 */
import { withDb, isDbAvailable } from "@/lib/db";
import {
  findWaitlistMatch,
  type CalendarAppointment,
  type WaitlistEntry,
  type FillResult,
  type AppointmentStatus,
} from "@/lib/waitlist-match";
import { listMockBookings } from "@/lib/schedule/mock-store";
import { addDays, helsinkiToUtc, todayInHelsinki } from "@/lib/schedule/time";
import { currentKlinikId } from "@/lib/authz";
import { isContactOptedOut, optedOutPhoneKeys } from "@/lib/compliance";

const DAY = 24 * 3600_000;

/** Mock-ajat tuleville päiville tästä hetkestä (demo pysyy "ajankohtaisena"). */
function at(dayOffset: number, hour: number, minute = 0): string {
  const d = new Date(Date.now() + dayOffset * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

/**
 * Sama demo-varauskirja kuin agentin check_availability-työkalulla
 * (lib/schedule/mock-store.ts), joten kalenteri ja tekoäly näkevät samat ajat.
 */
function mockAppointments(): CalendarAppointment[] {
  const today = todayInHelsinki();
  const out: CalendarAppointment[] = [];
  for (let i = 1; i <= 4; i++) {
    for (const b of listMockBookings(addDays(today, i))) {
      out.push({
        id: b.id,
        potilaanNimi: b.potilaanNimi,
        palvelu: b.palvelu,
        alkaa: helsinkiToUtc(b.date, b.start).toISOString(),
        tila: b.tila as AppointmentStatus,
      });
    }
  }
  return out;
}

function mockWaitlist(): WaitlistEntry[] {
  return [
    { id: "w1", potilaanNimi: "Laura Lehtonen", palvelu: "Implantti", toive: "Aamupäivät", prioriteetti: 2, tila: "odottaa", createdAt: at(-9, 10) },
    { id: "w2", potilaanNimi: "Mikael Nurmi", palvelu: "Hammaskiven poisto", toive: null, prioriteetti: 1, tila: "odottaa", createdAt: at(-6, 12) },
    { id: "w3", potilaanNimi: "Eeva Kallio", palvelu: "*", toive: "Mikä tahansa aika tällä viikolla", prioriteetti: 1, tila: "odottaa", createdAt: at(-4, 9) },
    { id: "w4", potilaanNimi: "Jari Toivonen", palvelu: "Juurihoito", toive: "Iltapäivät", prioriteetti: 0, tila: "odottaa", createdAt: at(-3, 15) },
    { id: "w5", potilaanNimi: "Sari Heinonen", palvelu: "Perustarkastus", toive: null, prioriteetti: 0, tila: "odottaa", createdAt: at(-1, 11) },
  ];
}

export type CalendarData = {
  appointments: CalendarAppointment[];
  waitlist: WaitlistEntry[];
  backend: "db" | "mock";
};

export async function getCalendarData(): Promise<CalendarData> {
  if (await isDbAvailable()) {
    const data = await withDb<CalendarData | null>(
      async (db) => {
        const klinikId = await currentKlinikId();
        if (!klinikId) return null;
        const klinik = { id: klinikId };
        const [appts, wl] = await Promise.all([
          db.appointment.findMany({
            where: { klinikId: klinik.id, alkaa: { gte: new Date(Date.now() - DAY) } },
            orderBy: { alkaa: "asc" },
            take: 100,
          }),
          db.waitlist.findMany({
            where: { klinikId: klinik.id, anonymizedAt: null },
            orderBy: [{ prioriteetti: "desc" }, { createdAt: "asc" }],
            take: 100,
          }),
        ]);
        return {
          backend: "db" as const,
          appointments: appts.map((a) => ({
            id: a.id,
            potilaanNimi: a.potilaanNimi,
            palvelu: a.palvelu,
            alkaa: a.alkaa.toISOString(),
            tila: a.tila as AppointmentStatus,
            korvattuAjallaId: a.korvattuAjallaId,
          })),
          waitlist: wl.map((w) => ({
            id: w.id,
            potilaanNimi: w.potilaanNimi,
            palvelu: w.palvelu,
            toive: w.toive,
            prioriteetti: w.prioriteetti,
            tila: w.tila as WaitlistEntry["tila"],
            appointmentId: w.appointmentId,
            createdAt: w.createdAt.toISOString(),
          })),
        };
      },
      null,
      "getCalendarData",
    );
    if (data) return data;
  }
  return { appointments: mockAppointments(), waitlist: mockWaitlist(), backend: "mock" };
}

/**
 * Peruu ajan ja täyttää sen jonosta (DB). Kaikki muutokset yhdessä
 * transaktiossa, jotta sama jonottaja ei voi saada kahta aikaa.
 * Palauttaa null, jos aikaa ei löydy tai se on jo peruttu.
 */
export async function cancelAndFillFromWaitlist(
  appointmentId: string,
  klinikId: string,
): Promise<FillResult | null> {
  return withDb<FillResult | null>(
    (db) =>
      db.$transaction(async (tx) => {
        const appt = await tx.appointment.findUnique({ where: { id: appointmentId } });
        // Toisen klinikan aika käsitellään kuin sitä ei olisi (ei paljasteta olemassaoloa).
        if (!appt || appt.klinikId !== klinikId || (appt.tila !== "varattu" && appt.tila !== "jonosta")) return null;

        // Uyum: jonottaja, joka on kieltäytynyt viesteistä (STOP), ei saa automaattista tarjousta.
        const optedOut = await optedOutPhoneKeys(appt.klinikId);
        const waiting = (
          await tx.waitlist.findMany({
            where: { klinikId: appt.klinikId, tila: "odottaa" },
          })
        ).filter((w) => !isContactOptedOut(w.yhteystieto, optedOut));
        const match = findWaitlistMatch(
          appt.palvelu,
          waiting.map((w) => ({
            id: w.id,
            potilaanNimi: w.potilaanNimi,
            palvelu: w.palvelu,
            toive: w.toive,
            prioriteetti: w.prioriteetti,
            tila: "odottaa" as const,
            createdAt: w.createdAt.toISOString(),
          })),
        );

        const toCal = (a: typeof appt): CalendarAppointment => ({
          id: a.id,
          potilaanNimi: a.potilaanNimi,
          palvelu: a.palvelu,
          alkaa: a.alkaa.toISOString(),
          tila: a.tila as AppointmentStatus,
          korvattuAjallaId: a.korvattuAjallaId,
        });

        if (!match) {
          const cancelled = await tx.appointment.update({
            where: { id: appt.id },
            data: { tila: "peruttu" },
          });
          return { cancelled: toCal(cancelled), filled: null, entry: null };
        }

        const row = waiting.find((w) => w.id === match.id)!;
        const filled = await tx.appointment.create({
          data: {
            klinikId: appt.klinikId,
            potilaanNimi: row.potilaanNimi,
            palvelu: appt.palvelu,
            alkaa: appt.alkaa,
            yhteystieto: row.yhteystieto,
            lahde: "waitlist",
            tila: "jonosta",
          },
        });
        const cancelled = await tx.appointment.update({
          where: { id: appt.id },
          data: { tila: "taytetty_jonosta", korvattuAjallaId: filled.id },
        });
        await tx.waitlist.update({
          where: { id: row.id },
          data: { tila: "varattu", appointmentId: filled.id },
        });

        return {
          cancelled: toCal(cancelled),
          filled: toCal(filled),
          entry: { ...match, tila: "varattu" as const, appointmentId: filled.id },
        };
      }),
    null,
    "cancelAndFillFromWaitlist",
  );
}
