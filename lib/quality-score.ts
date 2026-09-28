/**
 * GÖREV B — AI-avustajan laatupisteet (0–100).
 *
 * HUOM: tämä on vielä MOCK-kaava, ei oikea algoritmi. Se on eristetty tähän
 * funktioon, jotta se voidaan myöhemmin korvata oikealla datalla (esim.
 * keskustelujen arvioinnit, eskalaatioprosentti, no-show-vaikutus) koskematta
 * käyttöliittymään.
 *
 *   pisteet = 60 % konversio + 40 % vastausnopeus
 *   - konversio: 0 % → 0, ≥ CONVERSION_TARGET % → täydet pisteet
 *   - vastausnopeus: ≤ FAST_SEC → täydet pisteet, ≥ SLOW_SEC → 0
 */
const CONVERSION_WEIGHT = 0.6;
const SPEED_WEIGHT = 0.4;
const CONVERSION_TARGET = 40; // %
const FAST_SEC = 30;
const SLOW_SEC = 600;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function calculateQualityScore(input: {
  /** Konversio-% (0–100). */
  conversionRate: number;
  /** Keskimääräinen vastausaika sekunteina. */
  avgResponseSec: number;
}): number {
  const conversion = clamp01(input.conversionRate / CONVERSION_TARGET);
  const speed = clamp01(1 - (input.avgResponseSec - FAST_SEC) / (SLOW_SEC - FAST_SEC));
  return Math.round(100 * (CONVERSION_WEIGHT * conversion + SPEED_WEIGHT * speed));
}

export type QualityLevel = "good" | "ok" | "poor";

/** 85+ vihreä, 60–84 keltainen, < 60 punainen. */
export function qualityLevel(score: number): QualityLevel {
  if (score >= 85) return "good";
  if (score >= 60) return "ok";
  return "poor";
}
