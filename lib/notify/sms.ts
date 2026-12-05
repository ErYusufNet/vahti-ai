/**
 * Randevu bildirim sistemi — GÖREV D (valinnainen): SMS-ilmoitus uudesta
 * ajanvarauksesta Twilion kautta. Käyttää samaa `isTwilioConfigured()`-tarkistusta
 * kuin muu Twilio-koodi (SID + auth token + numero — pelkkä SID ei riitä
 * oikeaan lähetykseen). Ilman avaimia tämä ohitetaan hiljaa, ei virhettä.
 */
import { twilio, isTwilioConfigured } from "@/lib/voice/twilio";
import { env } from "@/lib/env";
import { toE164 } from "@/lib/phone";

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

export type PatientAppointmentSmsInput = {
  to: string; // potilaan numero siinä muodossa kuin hän sen antoi
  klinikNimi: string;
  palvelu: string;
  paiva: string; // "12.9.2026"
  kellonaika: string; // "HH:mm"
  cancelUrl: string;
  language?: "fi" | "en";
};

/**
 * Vahvistus-SMS POTILAALLE: ajan yhteenveto + peruutuslinkki. Erillinen klinikan
 * ilmoituksesta (sendAppointmentSms), sama käytös: ilman Twilio-avaimia ohitetaan
 * hiljaa. Numero muunnetaan E.164-muotoon; jos se ei onnistu, lähetys ohitetaan.
 */
export async function sendPatientAppointmentSms(
  input: PatientAppointmentSmsInput,
): Promise<{ sent: boolean; error?: string }> {
  if (!isTwilioConfigured()) return { sent: false };
  const to = toE164(input.to);
  if (!to) return { sent: false, error: "invalid-number" };

  const body =
    input.language === "en"
      ? `${input.klinikNimi}: your appointment (${input.palvelu}) is booked for ${input.paiva} at ${input.kellonaika}. ` +
        `To cancel: ${input.cancelUrl}`
      : `${input.klinikNimi}: aikasi (${input.palvelu}) on varattu ${input.paiva} klo ${input.kellonaika.replace(":", ".")}. ` +
        `Peru aika: ${input.cancelUrl}`;

  try {
    const client = twilio(env.twilioSid()!, env.twilioAuthToken()!);
    await client.messages.create({ to, from: env.twilioPhoneNumber()!, body });
    return { sent: true };
  } catch (err) {
    console.error("[notify:sms] potilaan vahvistus-SMS epäonnistui:", err);
    return { sent: false, error: String(err) };
  }
}

/**
 * Yleinen tekstiviesti potilaalle (avustajien viestit, kun WhatsApp ei ole
 * käytössä). Sama käytös kuin yllä: ilman Twilio-avaimia ei lähetetä.
 */
export async function sendSms(to: string, body: string): Promise<{ sent: boolean; error?: string }> {
  if (!isTwilioConfigured()) return { sent: false };
  const e164 = toE164(to);
  if (!e164) return { sent: false, error: "invalid-number" };
  try {
    const client = twilio(env.twilioSid()!, env.twilioAuthToken()!);
    await client.messages.create({ to: e164, from: env.twilioPhoneNumber()!, body: body.slice(0, 1500) });
    return { sent: true };
  } catch (err) {
    console.error("[notify:sms] SMS epäonnistui:", err);
    return { sent: false, error: String(err) };
  }
}
