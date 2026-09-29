import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isDbAvailable } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { phoneLast4 } from "@/lib/phone";
import { cancelAndFillFromWaitlist } from "@/lib/waitlist";
import { writeAudit } from "@/lib/audit";

/**
 * POST /api/public/appointments/:id/cancel — potilaan oma peruutus SMS-linkistä.
 * EI vaadi kirjautumista. Body: { phoneLast4: "1234" }.
 *
 * Turvamalli: id (arvaamaton cuid) + puhelinnumeron 4 viimeistä numeroa. Pelkkä linkki
 * ei riitä. Väärät yritykset rajataan muistinvaraisesti (kuten /api/voice-demo/call-me):
 *   - per aika:  MAX_FAILS_PER_ID väärää → aika lukittu LOCK_MS ajaksi
 *   - per IP:    MAX_FAILS_PER_IP väärää (eri ajoille) → IP lukittu LOCK_MS ajaksi
 * Laskurit ovat prosessikohtaisia ja nollautuvat uudelleenkäynnistyksessä.
 *
 * Vastaukset eivät kerro, mikä meni pieleen: 400 "invalid" (väärä numero / muoto),
 * 404 "not-found" (ei aikaa / ei enää peruttavissa), 429 "rate-limited".
 */
const MAX_FAILS_PER_ID = 5;
const MAX_FAILS_PER_IP = 20;
const WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;

type Counter = { fails: number; windowStart: number; lockedUntil: number };
const byId = new Map<string, Counter>();
const byIp = new Map<string, Counter>();

function isLocked(map: Map<string, Counter>, key: string, now: number): boolean {
  const c = map.get(key);
  return !!c && c.lockedUntil > now;
}

function registerFail(map: Map<string, Counter>, key: string, max: number, now: number) {
  let c = map.get(key);
  if (!c || now - c.windowStart > WINDOW_MS) c = { fails: 0, windowStart: now, lockedUntil: 0 };
  c.fails++;
  if (c.fails >= max) c.lockedUntil = now + LOCK_MS;
  map.set(key, c);
  // Siivous, ettei muisti kasva rajatta.
  if (map.size > 5000) {
    for (const [k, v] of map) if (v.lockedUntil < now && now - v.windowStart > WINDOW_MS) map.delete(k);
  }
}

function sameDigits(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

const CANCELLABLE = ["varattu", "jonosta"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();

  if (isLocked(byId, id, now) || isLocked(byIp, ip, now)) {
    return NextResponse.json({ ok: false, error: "rate-limited" }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as { phoneLast4?: unknown };
  const given = String(body.phoneLast4 ?? "").trim();
  if (!/^\d{4}$/.test(given)) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });

  if (!(await isDbAvailable())) {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }

  const appt = await prisma.appointment.findUnique({
    where: { id },
    select: { id: true, klinikId: true, tila: true, alkaa: true, palvelu: true, puhelin: true, yhteystieto: true },
  });
  if (!appt || !CANCELLABLE.includes(appt.tila) || appt.alkaa <= new Date()) {
    return NextResponse.json({ ok: false, error: "not-found" }, { status: 404 });
  }

  // Jonosta täytetyillä ajoilla numero on vain yhteystieto-kentässä.
  const expected = phoneLast4(appt.puhelin) ?? phoneLast4(appt.yhteystieto);
  if (!expected || !sameDigits(given, expected)) {
    registerFail(byId, id, MAX_FAILS_PER_ID, now);
    registerFail(byIp, ip, MAX_FAILS_PER_IP, now);
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  const result = await cancelAndFillFromWaitlist(appt.id, appt.klinikId);
  if (!result) return NextResponse.json({ ok: false, error: "not-found" }, { status: 404 });

  byId.delete(id);
  await writeAudit({
    action: "appointment.cancel",
    entity: "appointment",
    entityId: appt.id,
    klinikId: appt.klinikId,
    userId: null, // julkinen linkki: ei kirjautunutta käyttäjää
    userEmail: null,
    detail: { lahde: "patient-link", palvelu: appt.palvelu, alkaa: appt.alkaa.toISOString(), waitlistFilled: !!result.filled },
  });

  return NextResponse.json({ ok: true });
}
