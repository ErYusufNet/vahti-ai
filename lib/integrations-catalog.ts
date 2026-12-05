/**
 * Integraatioluettelo markkinointisivuille (/integrations + IntegrationShowcase).
 *
 * "active" VAIN, kun integraatio on oikeasti toteutettu koodissa:
 *   WhatsApp        lib/integrations/whatsapp.ts
 *   Twilio          lib/voice/twilio.ts, lib/notify/sms.ts
 *   Google Calendar lib/integrations/google-calendar.ts
 *   Resend          lib/notify/email.ts
 *   Soniox          lib/voice/soniox-stt.ts, lib/voice/soniox-tts.ts
 * Kaikki muut ovat "coming" (Tulossa). Älä merkitse mitään aktiiviseksi ilman koodia.
 * Oikeita logoja ei käytetä (tavaramerkit) — tilalla neutraali kirjainmonogrammi.
 */
export type IntegrationState = "active" | "coming";
export type CatalogItem = { id: string; name: string; mono: string; state: IntegrationState };
export type CatalogGroupKey = "messaging" | "calendar" | "voiceEmail" | "finnish" | "crm" | "automation";

export const INTEGRATION_GROUPS: { key: CatalogGroupKey; items: CatalogItem[] }[] = [
  {
    key: "messaging",
    items: [
      { id: "whatsapp", name: "WhatsApp", mono: "Wa", state: "active" },
      { id: "twilio", name: "Twilio (puhelu + SMS)", mono: "Tw", state: "active" },
      { id: "instagram", name: "Instagram DM", mono: "Ig", state: "coming" },
    ],
  },
  {
    key: "calendar",
    items: [{ id: "googleCalendar", name: "Google Calendar", mono: "GC", state: "active" }],
  },
  {
    key: "voiceEmail",
    items: [
      { id: "soniox", name: "Soniox (puheentunnistus + puhe)", mono: "So", state: "active" },
      { id: "resend", name: "Resend (sähköposti)", mono: "Re", state: "active" },
    ],
  },
  {
    key: "finnish",
    items: [
      { id: "nordhealth", name: "Nordhealth", mono: "Nh", state: "coming" },
      { id: "diarium", name: "Diarium", mono: "Di", state: "coming" },
      { id: "lifecare", name: "Lifecare", mono: "Lc", state: "coming" },
      { id: "vitec", name: "Vitec", mono: "Vi", state: "coming" },
    ],
  },
  {
    key: "crm",
    items: [
      { id: "hubspot", name: "HubSpot", mono: "Hs", state: "coming" },
      { id: "pipedrive", name: "Pipedrive", mono: "Pd", state: "coming" },
    ],
  },
  {
    key: "automation",
    items: [
      { id: "webhook", name: "Webhook API", mono: "{ }", state: "coming" },
      { id: "zapier", name: "Zapier", mono: "Za", state: "coming" },
    ],
  },
];

export const ACTIVE_INTEGRATIONS = INTEGRATION_GROUPS.flatMap((g) => g.items).filter((i) => i.state === "active");
