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

const DAY = 24 * 3600_000;

/** Mock-ajat tuleville päiville tästä hetkestä (demo pysyy "ajankohtaisena"). */
function at(dayOffset: number, hour: number, minute = 0): string {
  const d = new Date(Date.now() + dayOffset * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function mockAppointments(): CalendarAppointment[] {
  return [
    { id: "ap1", potilaanNimi: "Matti Virtanen", palvelu: "Implantti", alkaa: at(1, 9), tila: "varattu" },
    { id: "ap2", potilaanNimi: "Anna Nieminen", palvelu: "Näkymätön oikomishoito", alkaa: at(1, 11, 30), tila: "varattu" },
    { id: "ap3", potilaanNimi: "Pekka Hämäläinen", palvelu: "Perustarkastus", alkaa: at(1, 14), tila: "varattu" },
    { id: "ap4", potilaanNimi: "Liisa Korhonen", palvelu: "Klinikkavalkaisu", alkaa: at(2, 10), tila: "varattu" },
    { id: "ap5", potilaanNimi: "Emma Järvinen", palvelu: "Hammaskiven poisto", alkaa: at(2, 13, 15), tila: "varattu" },
    { id: "ap6", potilaanNimi: "Antti Laaksonen", palvelu: "Implantti", alkaa: at(3, 9), tila: "varattu" },
    { id: "ap7", potilaanNimi: "Timo Rantala", palvelu: "Juurihoito", alkaa: at(3, 15), tila: "varattu" },
    { id: "ap8", potilaanNimi: "Hanna Väisänen", palvelu: "Perustarkastus", alkaa: at(4, 8, 30), tila: "varattu" },
  ];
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
        const klinik = await db.klinik.findFirst();
        if (!klinik) return null;
        const [appts, wl] = await Promise.all([
          db.appointment.findMany({
            where: { klinikId: klinik.id, alkaa: { gte: new Date(Date.now() - DAY) } },
            orderBy: { alkaa: "asc" },
            take: 100,
          }),
          db.waitlist.findMany({
            where: { klinikId: klinik.id },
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
export async function cancelAndFillFromWaitlist(appointmentId: string): Promise<FillResult | null> {
  return withDb<FillResult | null>(
    (db) =>
      db.$transaction(async (tx) => {
        const appt = await tx.appointment.findUnique({ where: { id: appointmentId } });
        if (!appt || (appt.tila !== "varattu" && appt.tila !== "jonosta")) return null;

        const waiting = await tx.waitlist.findMany({
          where: { klinikId: appt.klinikId, tila: "odottaa" },
        });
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
