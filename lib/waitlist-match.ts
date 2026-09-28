/**
 * GÖREV D — jonotuslistan täyttölogiikka (puhdas funktio, ei DB-riippuvuuksia),
 * jotta samaa sääntöä voidaan käyttää sekä palvelimella (lib/waitlist.ts)
 * että mock-tilan simulaatiossa selaimessa (CalendarView).
 */

export type AppointmentStatus = "varattu" | "peruttu" | "taytetty_jonosta" | "jonosta";

export type CalendarAppointment = {
  id: string;
  potilaanNimi: string;
  palvelu: string;
  alkaa: string; // ISO
  tila: AppointmentStatus;
  korvattuAjallaId?: string | null;
};

export type WaitlistEntry = {
  id: string;
  potilaanNimi: string;
  palvelu: string; // "*" = mikä tahansa aika käy
  toive?: string | null;
  prioriteetti: number;
  tila: "odottaa" | "varattu";
  appointmentId?: string | null;
  createdAt: string; // ISO
};

export const ANY_SERVICE = "*";

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Valitsee jonosta seuraavan sopivan potilaan vapautuneeseen aikaan:
 *  1. vain odottavat
 *  2. sama hoito ensin, sitten ne joille "mikä tahansa aika käy"
 *  3. korkeampi prioriteetti ensin
 *  4. pisimpään jonottanut ensin
 */
export function findWaitlistMatch(
  palvelu: string,
  entries: WaitlistEntry[],
): WaitlistEntry | null {
  const wanted = norm(palvelu);
  const candidates = entries.filter(
    (e) => e.tila === "odottaa" && (norm(e.palvelu) === wanted || e.palvelu === ANY_SERVICE),
  );
  candidates.sort((a, b) => {
    const exactA = a.palvelu === ANY_SERVICE ? 1 : 0;
    const exactB = b.palvelu === ANY_SERVICE ? 1 : 0;
    if (exactA !== exactB) return exactA - exactB;
    if (a.prioriteetti !== b.prioriteetti) return b.prioriteetti - a.prioriteetti;
    return a.createdAt.localeCompare(b.createdAt);
  });
  return candidates[0] ?? null;
}

export type FillResult = {
  cancelled: CalendarAppointment; // tila: taytetty_jonosta | peruttu
  filled: CalendarAppointment | null; // uusi jonosta tehty varaus
  entry: WaitlistEntry | null; // jonottaja, jolle aika annettiin (tila: varattu)
};

/** Mock-tilan simulaatio: sama lopputulos kuin DB-polulla, mutta muistissa. */
export function simulateCancelAndFill(
  appointment: CalendarAppointment,
  entries: WaitlistEntry[],
): FillResult {
  const match = findWaitlistMatch(appointment.palvelu, entries);
  if (!match) {
    return { cancelled: { ...appointment, tila: "peruttu" }, filled: null, entry: null };
  }
  const filled: CalendarAppointment = {
    id: `${appointment.id}_jono_${match.id}`,
    potilaanNimi: match.potilaanNimi,
    palvelu: appointment.palvelu,
    alkaa: appointment.alkaa,
    tila: "jonosta",
  };
  return {
    cancelled: { ...appointment, tila: "taytetty_jonosta", korvattuAjallaId: filled.id },
    filled,
    entry: { ...match, tila: "varattu", appointmentId: filled.id },
  };
}
