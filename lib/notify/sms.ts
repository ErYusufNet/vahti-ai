/**
 * Randevu bildirim sistemi — GÖREV D (valinnainen): SMS-ilmoitus uudesta
 * ajanvarauksesta Twilion kautta. Käyttää samaa `isTwilioConfigured()`-tarkistusta
 * kuin muu Twilio-koodi (SID + auth token + numero — pelkkä SID ei riitä
 * oikeaan lähetykseen). Ilman avaimia tämä ohitetaan hiljaa, ei virhettä.
 */
import { twilio, isTwilioConfigured } from "@/lib/voice/twilio";
import { env } from "@/lib/env";

export type AppointmentSmsInput = {
  to: string;
  potilaanNimi: string;
  paiva: string; // "12.9.2026"
  kellonaika: string; // "HH:mm"
};

export async function sendAppointmentSms(
  input: AppointmentSmsInput,
): Promise<{ sent: boolean; error?: string }> {
  if (!isTwilioConfigured()) return { sent: false };

  try {
    const client = twilio(env.twilioSid()!, env.twilioAuthToken()!);
    await client.messages.create({
      to: input.to,
      from: env.twilioPhoneNumber()!,
      body: `Uusi ajanvaraus: ${input.potilaanNimi}, ${input.paiva} ${input.kellonaika}`,
    });
    return { sent: true };
  } catch (err) {
    console.error("[notify:sms] Twilio SMS epäonnistui:", err);
    return { sent: false, error: String(err) };
  }
}
