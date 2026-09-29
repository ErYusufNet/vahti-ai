/**
 * Puhelinnumeroiden vertailu ja muotoilu. Agentti tallentaa numeron siinä muodossa
 * kuin potilas sen sanoi ("040 123 4567", "+358 40 1234567", "0401234567"),
 * joten suora merkkijonovertailu ei riitä.
 */

/** Vertailuavain: vain numerot, suomalainen 0-alku → 358, 00-alku → pois. */
export function phoneKey(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `358${digits.slice(1)}`;
  return digits;
}

/** Sama numero? Vähintään 6 numeroa, jottei esim. sähköpostin numerot osu. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = phoneKey(a);
  return ka.length >= 6 && ka === phoneKey(b);
}

/** E.164-muoto Twiliolle ("+358401234567"); null, jos ei näytä puhelinnumerolta. */
export function toE164(raw: string | null | undefined): string | null {
  const key = phoneKey(raw);
  return key.length >= 8 && key.length <= 15 ? `+${key}` : null;
}

/** Numeron neljä viimeistä numeroa (tai null, jos numeroita on alle neljä). */
export function phoneLast4(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}
