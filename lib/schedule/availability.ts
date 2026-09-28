/**
 * Agentin ajanvarauslogiikka: vapaat ajat ja varauksen luonti.
 *
 * Tietolähde: tietokanta (Appointment + BusinessHours), jos käytettävissä,
 * muuten Auroran demo-varauskirja (lib/schedule/mock-store.ts). Sama
 * laskenta molemmille, joten mock-tila käyttäytyy kuin oikea.
 *
 * create_appointment tarkistaa vapauden AINA uudelleen ennen tallennusta,
 * joten päällekkäistä varausta ei synny, vaikka malli yrittäisi varata
 * tarkistamatta.
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { currentKlinikId, currentOrSeedKlinikId } from "@/lib/authz";
import {
  addDays,
  fromMinutes,
  helsinkiToUtc,
  isoWeekday,
  isValidDate,
  isValidTime,
  toHelsinki,
  toMinutes,
  todayInHelsinki,
} from "./time";
import { addMockBooking, listMockBookings } from "./mock-store";

export const SLOT_STEP_MIN = 15;
export const DEFAULT_VISIT_MIN = 30;
/** Tilat, jotka varaavat ajan kalenterista. */
export const BLOCKING_STATUSES = ["odottaa", "varattu", "jonosta"];

/** Oletusaukioloajat (sama kuin tietopankin "Aukioloajat": ma–pe 8–18, la 9–14). */
export const DEFAULT_BUSINESS_HOURS: Record<number, { avaa: string; sulkee: string }> = {
  1: { avaa: "08:00", sulkee: "18:00" },
  2: { avaa: "08:00", sulkee: "18:00" },
  3: { avaa: "08:00", sulkee: "18:00" },
  4: { avaa: "08:00", sulkee: "18:00" },
  5: { avaa: "08:00", sulkee: "18:00" },
  6: { avaa: "09:00", sulkee: "14:00" },
};

const WEEKDAY_FI = ["", "maanantai", "tiistai", "keskiviikko", "torstai", "perjantai", "lauantai", "sunnuntai"];

type Interval = { start: number; end: number }; // minuutteja keskiyöstä
type Hours = { avaa: string; sulkee: string } | null;
type Backend = "db" | "mock";

async function backend(): Promise<Backend> {
  return (await isDbAvailable()) ? "db" : "mock";
}

/** Kirjautuneen käyttäjän klinikka; julkiselle agentille (ei istuntoa) oletusklinikka, ks. lib/authz.ts. */
async function getKlinikId(): Promise<string | null> {
  return withDb(() => currentKlinikId(), null, "klinikId");
}

async function getHours(date: string, be: Backend): Promise<Hours> {
  const wd = isoWeekday(date);
  if (be === "db") {
    const rows = await withDb(
      async (db) => {
        const klinikId = await getKlinikId();
        return klinikId ? db.businessHours.findMany({ where: { klinikId } }) : [];
      },
      [],
      "businessHours",
    );
    // Jos klinikka on määrittänyt aukioloajat, puuttuva päivä = suljettu.
    if (rows.length > 0) {
      const row = rows.find((r) => r.viikonpaiva === wd);
      return row ? { avaa: row.avaa, sulkee: row.sulkee } : null;
    }
  }
  return DEFAULT_BUSINESS_HOURS[wd] ?? null;
}

async function getBusy(date: string, be: Backend): Promise<Interval[]> {
  if (be === "db") {
    const from = helsinkiToUtc(date, "00:00");
    const to = helsinkiToUtc(addDays(date, 1), "00:00");
    const rows = await withDb(
      async (db) => {
        const klinikId = await getKlinikId();
        if (!klinikId) return [];
        return db.appointment.findMany({
          where: { klinikId, alkaa: { gte: from, lt: to }, tila: { in: BLOCKING_STATUSES } },
          select: { alkaa: true, kestoMin: true },
        });
      },
      [],
      "busySlots",
    );
    return rows.map((r) => {
      const start = toMinutes(toHelsinki(r.alkaa).time);
      return { start, end: start + r.kestoMin };
    });
  }
  return listMockBookings(date)
    .filter((b) => BLOCKING_STATUSES.includes(b.tila))
    .map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.start) + b.kestoMin }));
}

function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

/** Kaikki vapaat aloitusajat (15 min välein), joihin `durationMin` mahtuu. */
function freeStarts(date: string, hours: Hours, busy: Interval[], durationMin: number, now: Date): number[] {
  if (!hours) return [];
  const open = toMinutes(hours.avaa);
  const close = toMinutes(hours.sulkee);
  // Tänään: ei menneitä aikoja (pyöristetään seuraavaan vartin rajaan).
  const today = todayInHelsinki(now);
  const earliest = date === today ? Math.ceil((toMinutes(toHelsinki(now).time) + 1) / SLOT_STEP_MIN) * SLOT_STEP_MIN : 0;
  const out: number[] = [];
  for (let t = Math.max(open, earliest); t + durationMin <= close; t += SLOT_STEP_MIN) {
    if (!busy.some((b) => t < b.end && b.start < t + durationMin)) out.push(t);
  }
  return out;
}

export type AvailabilityQuery = {
  date: string;
  time?: string;
  timeRange?: string; // "HH:mm-HH:mm"
  durationMin?: number;
};

export type AvailabilityResult = {
  ok: boolean;
  error?: string;
  date: string;
  weekday?: string;
  open?: boolean;
  opening_hours?: string | null;
  visit_length_min?: number;
  requested_time?: string;
  requested_time_available?: boolean;
  nearest_alternatives?: string[];
  time_range?: string;
  free_slots?: string[];
  busy_periods?: { start: string; end: string }[];
  next_available?: { date: string; weekday: string; first_free_slots: string[] } | null;
};

export async function checkAvailability(q: AvailabilityQuery, now = new Date()): Promise<AvailabilityResult> {
  const date = q.date?.trim();
  if (!isValidDate(date)) return { ok: false, date, error: "Virheellinen päivämäärä — käytä muotoa YYYY-MM-DD." };
  if (date < todayInHelsinki(now)) return { ok: false, date, error: "Päivämäärä on menneisyydessä." };
  if (q.time && !isValidTime(q.time)) return { ok: false, date, error: "Virheellinen kellonaika — käytä muotoa HH:mm." };

  const durationMin = Math.min(Math.max(q.durationMin ?? DEFAULT_VISIT_MIN, SLOT_STEP_MIN), 240);
  const be = await backend();
  const hours = await getHours(date, be);
  const busy = mergeIntervals(await getBusy(date, be));
  const free = freeStarts(date, hours, busy, durationMin, now);

  const result: AvailabilityResult = {
    ok: true,
    date,
    weekday: WEEKDAY_FI[isoWeekday(date)],
    open: !!hours,
    opening_hours: hours ? `${hours.avaa}–${hours.sulkee}` : null,
    visit_length_min: durationMin,
    busy_periods: busy.map((b) => ({ start: fromMinutes(b.start), end: fromMinutes(b.end) })),
  };

  let shown = free;
  const range = q.timeRange?.match(/^(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})$/);
  if (range && isValidTime(range[1]) && isValidTime(range[2])) {
    const [from, to] = [toMinutes(range[1]), toMinutes(range[2])];
    shown = free.filter((t) => t >= from && t < to);
    result.time_range = `${range[1]}-${range[2]}`;
  }
  result.free_slots = shown.map(fromMinutes);

  if (q.time) {
    const t = toMinutes(q.time);
    result.requested_time = q.time;
    result.requested_time_available = free.includes(t);
    if (!result.requested_time_available) {
      const before = [...free].reverse().find((f) => f < t);
      const after = free.find((f) => f > t);
      result.nearest_alternatives = [before, after]
        .filter((x): x is number => x !== undefined)
        .map(fromMinutes);
    }
  }

  // Ei yhtään vapaata aikaa pyydetyllä välillä → seuraava päivä, jolla on tilaa.
  if (shown.length === 0 && !(q.time && result.requested_time_available)) {
    result.next_available = null;
    for (let i = 1; i <= 14; i++) {
      const d = addDays(date, i);
      const h = await getHours(d, be);
      if (!h) continue;
      const f = freeStarts(d, h, mergeIntervals(await getBusy(d, be)), durationMin, now);
      if (f.length) {
        result.next_available = { date: d, weekday: WEEKDAY_FI[isoWeekday(d)], first_free_slots: f.slice(0, 4).map(fromMinutes) };
        break;
      }
    }
  }

  return result;
}

export type BookingInput = {
  patientName: string;
  phone: string;
  date: string;
  time: string;
  serviceType: string;
  durationMin?: number;
};

export type BookingResult =
  | {
      ok: true;
      appointmentId: string;
      date: string;
      time: string;
      durationMin: number;
      patientName: string;
      serviceType: string;
      status: "varattu";
      backend: Backend;
    }
  | { ok: false; error: string; nearest_alternatives?: string[] };

/** Luo varauksen VAIN jos aika on yhä vapaa (tarkistus + tallennus). */
export async function bookAppointment(input: BookingInput, now = new Date()): Promise<BookingResult> {
  const patientName = input.patientName?.trim();
  const phone = input.phone?.trim();
  const serviceType = input.serviceType?.trim();
  if (!patientName || !phone || !serviceType) {
    return { ok: false, error: "Potilaan nimi, puhelinnumero ja hoito vaaditaan." };
  }
  const durationMin = Math.min(Math.max(input.durationMin ?? DEFAULT_VISIT_MIN, SLOT_STEP_MIN), 240);

  const check = await checkAvailability({ date: input.date, time: input.time, durationMin }, now);
  if (!check.ok) return { ok: false, error: check.error ?? "Virheellinen aika." };
  if (!check.requested_time_available) {
    return {
      ok: false,
      error: `Aika ${input.date} klo ${input.time} ei ole vapaana (varattu tai aukioloajan ulkopuolella).`,
      nearest_alternatives: check.nearest_alternatives,
    };
  }

  const be = await backend();
  if (be === "mock") {
    const b = addMockBooking({
      potilaanNimi: patientName,
      palvelu: serviceType,
      puhelin: phone,
      date: input.date,
      start: input.time,
      kestoMin: durationMin,
      tila: "varattu",
    });
    return { ok: true, appointmentId: b.id, date: input.date, time: input.time, durationMin, patientName, serviceType, status: "varattu", backend: "mock" };
  }

  const alkaa = helsinkiToUtc(input.date, input.time);
  const loppuu = new Date(alkaa.getTime() + durationMin * 60_000);
  const created = await withDb(
    (db) =>
      db.$transaction(async (tx) => {
        // Uudelleentarkistus transaktion sisällä: ei päällekkäisiä varauksia.
        // Klinikka ennen päällekkäisyystarkistusta: vain saman klinikan varaukset estävät ajan.
        const klinikId = await currentOrSeedKlinikId();
        if (!klinikId) return null;
        const overlapping = await tx.appointment.findMany({
          where: {
            klinikId,
            tila: { in: BLOCKING_STATUSES },
            alkaa: { lt: loppuu, gte: new Date(alkaa.getTime() - 240 * 60_000) },
          },
          select: { alkaa: true, kestoMin: true },
        });
        if (overlapping.some((a) => a.alkaa.getTime() + a.kestoMin * 60_000 > alkaa.getTime())) return null;

        return tx.appointment.create({
          data: {
            klinikId,
            potilaanNimi: patientName,
            palvelu: serviceType,
            puhelin: phone,
            yhteystieto: phone,
            alkaa,
            kestoMin: durationMin,
            lahde: "agent",
            tila: "varattu",
            calendarSyncStatus: "not_configured",
          },
          select: { id: true },
        });
      }),
    null,
    "bookAppointment",
  );

  if (!created) {
    return { ok: false, error: "Aika ehdittiin juuri varata tai tallennus epäonnistui — tarkista vapaat ajat uudelleen." };
  }
  return { ok: true, appointmentId: created.id, date: input.date, time: input.time, durationMin, patientName, serviceType, status: "varattu", backend: "db" };
}
