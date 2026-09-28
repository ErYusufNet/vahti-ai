import { NextResponse } from "next/server";
import { twilio, isTwilioConfigured } from "@/lib/voice/twilio";
import { env } from "@/lib/env";

/**
 * GÖREV I — "Beni Ara" -demo: käynnistää oikean Twilio-lähtevän puhelun,
 * joka yhdistetään samaan TwiML-webhookiin kuin saapuvat puhelut
 * (/api/webhooks/twilio/voice). Ilman Twilio-avaimia tämä reitti palauttaa
 * 503:n — käyttöliittymä pysyy silloin "Tulossa"-tilassa (ks. CallMeWidget).
 */

const E164 = /^\+[1-9]\d{6,14}$/;

// Yksinkertainen muistinvarainen jäähdytys per IP — estää ilmeisimmän väärinkäytön
// tälle julkiselle markkinointisivun lomakkeelle. Nollautuu palvelimen uudelleenkäynnistyksessä.
const lastCallAt = new Map<string, number>();
const COOLDOWN_MS = 60_000;

export async function POST(req: Request) {
  if (!isTwilioConfigured()) {
    return NextResponse.json(
      { ok: false, error: "not-configured" },
      { status: 503 },
    );
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const now = Date.now();
  const last = lastCallAt.get(ip);
  if (last && now - last < COOLDOWN_MS) {
    return NextResponse.json(
      { ok: false, error: "rate-limited" },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  if (!E164.test(phone)) {
    return NextResponse.json(
      { ok: false, error: "invalid-phone" },
      { status: 400 },
    );
  }

  lastCallAt.set(ip, now);

  try {
    const client = twilio(env.twilioSid()!, env.twilioAuthToken()!);
    await client.calls.create({
      to: phone,
      from: env.twilioPhoneNumber()!,
      url: `${env.appBaseUrl()}/api/webhooks/twilio/voice`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[call-me] Twilio-puhelun käynnistys epäonnistui:", err);
    return NextResponse.json(
      { ok: false, error: "twilio-error" },
      { status: 502 },
    );
  }
}
