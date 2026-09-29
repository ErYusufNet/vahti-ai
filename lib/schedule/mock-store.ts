/**
 * Hammasklinikka Auroran demo-ajanvarauskirja (käytetään, kun tietokantaa ei
 * ole). Deterministinen: sama päivä tuottaa aina samat varaukset, ja agentin
 * tekemät uudet varaukset säilyvät prosessin muistissa (kuten lib/voice/store),
 * joten check_availability → create_appointment → check_availability pysyy
 * johdonmukaisena.
 *
 * TESTISKENAARIO: "huomisen" arkipäivä on täynnä klo 8.00–15.45, lisäksi
 * 16.15–16.30 on varattu. Vapaana siis vain 15.45–16.15 ja 16.30–18.00
 * → "onko 16.15 vapaana?" → "ei, mutta 15.45 tai 16.30 käy".
 */
import { addDays, isoWeekday, todayInHelsinki } from "./time";

export type MockBooking = {
  id: string;
  potilaanNimi: string;
  palvelu: string;
  puhelin: string | null;
  date: string; // YYYY-MM-DD (Helsinki)
  start: string; // HH:mm
  kestoMin: number;
  tila: "odottaa" | "varattu" | "peruttu" | "jonosta" | "taytetty_jonosta";
};

type Slot = [start: string, kestoMin: number, nimi: string, palvelu: string];

const SCENARIO_DAY: Slot[] = [
  ["08:00", 45, "Pekka Hämäläinen", "Perustarkastus"],
  ["08:45", 45, "Emma Järvinen", "Hammaskiven poisto"],
  ["09:30", 60, "Matti Virtanen", "Implantti"],
  ["10:30", 30, "Katri Salminen", "Perustarkastus"],
  ["11:00", 60, "Timo Rantala", "Juurihoito"],
  ["12:00", 30, "Hanna Väisänen", "Perustarkastus"],
  ["12:30", 45, "Liisa Korhonen", "Klinikkavalkaisu"],
  ["13:15", 60, "Anna Nieminen", "Näkymätön oikomishoito"],
  ["14:15", 45, "Olli Mattila", "Hammaskiven poisto"],
  ["15:00", 45, "Sofia Laine", "Juurihoito"],
  // 15.45–16.15 vapaa
  ["16:15", 15, "Juha Mäkinen", "Kontrollikäynti"],
  // 16.30–18.00 vapaa
];

const WEEKDAY_TEMPLATES: [start: string, kestoMin: number, palvelu: string][][] = [
  [["08:00", 60, "Implantti"], ["09:30", 45, "Perustarkastus"], ["11:00", 30, "Hammaskiven poisto"], ["13:00", 60, "Juurihoito"], ["14:30", 45, "Perustarkastus"], ["16:00", 30, "Klinikkavalkaisu"]],
  [["08:30", 45, "Perustarkastus"], ["10:00", 60, "Näkymätön oikomishoito"], ["12:00", 45, "Hammaskiven poisto"], ["14:00", 30, "Perustarkastus"], ["15:00", 60, "Implantti"], ["17:00", 30, "Kontrollikäynti"]],
  [["09:00", 30, "Perustarkastus"], ["10:15", 45, "Juurihoito"], ["11:30", 60, "Implantti"], ["13:30", 45, "Hammaskiven poisto"], ["15:30", 30, "Perustarkastus"]],
];
const SATURDAY: [string, number, string][] = [["09:00", 45, "Perustarkastus"], ["11:00", 30, "Hammaskiven poisto"]];

const NAME_POOL = [
  "Aino Lehtinen", "Eero Saarinen", "Helmi Koivisto", "Onni Heikkilä", "Venla Ahonen",
  "Leevi Turunen", "Iida Laitinen", "Elias Hiltunen", "Siiri Kinnunen", "Aarne Peltonen",
];

const store = new Map<string, MockBooking[]>();

/** Ensimmäinen arkipäivä huomisesta alkaen (testiskenaarion päivä). */
export function scenarioDate(now = new Date()): string {
  let d = addDays(todayInHelsinki(now), 1);
  while (isoWeekday(d) > 5) d = addDays(d, 1);
  return d;
}

function seed(date: string): MockBooking[] {
  const wd = isoWeekday(date);
  if (date === scenarioDate()) {
    return SCENARIO_DAY.map(([start, kestoMin, potilaanNimi, palvelu], i) => ({
      id: `mock_${date}_${i}`, potilaanNimi, palvelu, puhelin: null, date, start, kestoMin, tila: "varattu",
    }));
  }
  const dayNum = Number(date.replaceAll("-", ""));
  const template = wd === 6 ? SATURDAY : wd === 7 ? [] : WEEKDAY_TEMPLATES[dayNum % WEEKDAY_TEMPLATES.length];
  return template.map(([start, kestoMin, palvelu], i) => ({
    id: `mock_${date}_${i}`,
    potilaanNimi: NAME_POOL[(dayNum + i) % NAME_POOL.length],
    palvelu,
    puhelin: null,
    date,
    start,
    kestoMin,
    tila: "varattu",
  }));
}

export function listMockBookings(date: string): MockBooking[] {
  if (!store.has(date)) store.set(date, seed(date));
  return store.get(date)!;
}

/** Kaikki muistissa olevat demovaraukset (vain jo avatut päivät — agentin varaukset ovat aina mukana). */
export function allMockBookings(): MockBooking[] {
  return [...store.values()].flat();
}

/** Peruu demovarauksen (tila → peruttu). Palauttaa false, jos ei löydy tai ei ole aktiivinen. */
export function cancelMockBooking(id: string): boolean {
  const b = allMockBookings().find((x) => x.id === id);
  if (!b || (b.tila !== "varattu" && b.tila !== "jonosta")) return false;
  b.tila = "peruttu";
  return true;
}

export function addMockBooking(b: Omit<MockBooking, "id">): MockBooking {
  const list = listMockBookings(b.date);
  const booking = { ...b, id: `mock_${b.date}_new_${list.length}` };
  list.push(booking);
  list.sort((x, y) => x.start.localeCompare(y.start));
  return booking;
}
