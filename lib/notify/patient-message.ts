/**
 * Avustajien viesti potilaalle: WhatsApp (jos WHATSAPP_TOKEN + PHONE_ID), muuten
 * SMS (jos Twilio on konfiguroitu), muuten vain loki ("mock"). Oikea lähetys
 * tapahtuu siis vain, kun kyseinen kanava on konfiguroitu.
 */
import { isWhatsAppConfigured, sendWhatsAppText } from "@/lib/integrations/whatsapp";
import { isTwilioConfigured } from "@/lib/voice/twilio";
import { sendSms } from "./sms";
import { toE164 } from "@/lib/phone";

export type PatientDelivery = "whatsapp" | "sms" | "mock" | "error";

export function patientChannel(): "whatsapp" | "sms" | "simulaatio" {
  if (isWhatsAppConfigured()) return "whatsapp";
  if (isTwilioConfigured()) return "sms";
  return "simulaatio";
}

export async function sendPatientMessage(to: string, body: string): Promise<PatientDelivery> {
  try {
    if (isWhatsAppConfigured()) {
      const e164 = toE164(to);
      // Meta odottaa numeroa ilman "+"-merkkiä.
      const r = await sendWhatsAppText(e164 ? e164.slice(1) : to, body);
      return r.mode === "live" ? "whatsapp" : "mock";
    }
    if (isTwilioConfigured()) {
      const r = await sendSms(to, body);
      return r.sent ? "sms" : "error";
    }
  } catch (err) {
    console.error("[patient-message] lähetys epäonnistui:", err);
    return "error";
  }
  console.log(`[patient-message] (simulaatio) → ${to}: ${body.slice(0, 160)}`);
  return "mock";
}
