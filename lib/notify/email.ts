/**
 * Randevu bildirim sistemi — GÖREV A: sähköposti-ilmoitus uudesta
 * ajanvarauksesta (Resend). Ilman RESEND_API_KEY:tä lähetys menee
 * mock-tilaan (kirjataan konsoliin) eikä sovellus kaadu — sama periaate
 * kuin muissa integraatioissa (ks. lib/env.ts).
 */
import { env } from "@/lib/env";

export function isEmailConfigured(): boolean {
  return !!env.resendApiKey();
}

export type AppointmentEmailInput = {
  to: string;
  potilaanNimi: string;
  palvelu: string;
  /** Suomeksi muotoiltu päivämäärä, esim. "12.9.2026". */
  paiva: string;
  /** "HH:mm" */
  kellonaika: string;
  yhteystieto?: string | null;
};

function buildAppointmentEmail(input: AppointmentEmailInput) {
  const subject = `Vahti AI — Uusi ajanvaraus: ${input.paiva} ${input.kellonaika}`;
  const text = [
    `Uusi ajanvaraus: ${input.potilaanNimi}, ${input.paiva} ${input.kellonaika}, ${input.palvelu}, ${input.yhteystieto ?? "puhelin/sähköposti ei annettu"}`,
    "",
    `Potilas: ${input.potilaanNimi}`,
    `Aika: ${input.paiva} klo ${input.kellonaika}`,
    `Palvelu/syy: ${input.palvelu}`,
    `Yhteystieto: ${input.yhteystieto ?? "ei annettu"}`,
    "",
    "Tämä on automaattinen ilmoitus Vahti AI -järjestelmästä.",
  ].join("\n");
  return { subject, text };
}

export type SendResult = { sent: boolean; mode: "resend" | "mock"; error?: string };

/** Lähettää ajanvarausilmoituksen. `to` puuttuessa (klinikalla ei sähköpostia) ei tee mitään. */
export async function sendAppointmentEmail(
  input: AppointmentEmailInput,
): Promise<SendResult> {
  const { subject, text } = buildAppointmentEmail(input);

  if (!isEmailConfigured()) {
    console.log("[notify:email] MOCK (RESEND_API_KEY puuttuu) →", input.to, "\n" + text);
    return { sent: false, mode: "mock" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.resendApiKey()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: env.resendFromEmail(),
        to: [input.to],
        subject,
        text,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[notify:email] Resend-lähetys epäonnistui:", res.status, detail);
      return { sent: false, mode: "resend", error: `HTTP ${res.status}` };
    }
    return { sent: true, mode: "resend" };
  } catch (err) {
    console.error("[notify:email] Resend-kutsu epäonnistui:", err);
    return { sent: false, mode: "resend", error: String(err) };
  }
}
