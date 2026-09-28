/**
 * Aikavyöhykeapurit: klinikan ajat ovat aina Europe/Helsinki -seinäkelloaikaa
 * (palvelin voi pyöriä UTC:ssä, esim. Vercel). Ei ulkoisia kirjastoja.
 */
export const CLINIC_TZ = "Europe/Helsinki";

const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLINIC_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function wallClock(d: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    ms: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second),
  };
}

/** "YYYY-MM-DD" + "HH:mm" Helsingin aikaa → UTC-Date (kesäaika huomioitu). */
export function helsinkiToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Kaksi kierrosta riittää myös kesäaikasiirtymän ympärillä.
  let utc = guess - (wallClock(new Date(guess)).ms - guess);
  utc = guess - (wallClock(new Date(utc)).ms - utc);
  return new Date(utc);
}

/** UTC-Date → { date: "YYYY-MM-DD", time: "HH:mm" } Helsingin aikaa. */
export function toHelsinki(d: Date): { date: string; time: string } {
  const { date, time } = wallClock(d);
  return { date, time };
}

/** Tämän päivän päivämäärä Helsingissä ("YYYY-MM-DD"). */
export function todayInHelsinki(now = new Date()): string {
  return toHelsinki(now).date;
}

/** Päivämäärä + n päivää (kalenteripäivinä, aikavyöhykkeestä riippumatta). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** ISO-viikonpäivä 1 = ma … 7 = su. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export const fromMinutes = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export const isValidDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export const isValidTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
