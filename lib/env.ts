/**
 * Keskitetty ympäristömuuttujien luku + integraatioiden tila.
 *
 * Perusperiaate koko projektissa: koodi on kirjoitettu oikeilla API-kutsuilla,
 * mutta jos avain puuttuu, integraatio menee "demo/mock"-tilaan eikä kaada
 * sovellusta. `integrationStatus()` kertoo, mikä on kytketty.
 */

function get(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v && v.length > 0 ? v : undefined;
}

/** Anthropic-avain on "oikea" vain jos se ei ole tyhjä eikä placeholder. */
export function anthropicKey(): string | undefined {
  const key = get("ANTHROPIC_API_KEY");
  if (!key) return undefined;
  if (key.includes("xxxx") || key === "sk-ant-fake") return undefined;
  return key.startsWith("sk-ant-") && key.length > 24 ? key : undefined;
}

export const env = {
  // Görev 2
  anthropicModel: () => get("ANTHROPIC_MODEL") ?? "claude-sonnet-5",
  /** Sesli demon (/api/chat/stream) malli — nopea Haiku; vaihda takaisin esim. "claude-sonnet-5". */
  anthropicVoiceModel: () => get("ANTHROPIC_VOICE_MODEL") ?? "claude-haiku-4-5",

  // Görev 5 — WhatsApp Business Cloud API
  whatsappToken: () => get("WHATSAPP_TOKEN"),
  whatsappPhoneId: () => get("WHATSAPP_PHONE_ID"),
  whatsappVerifyToken: () => get("WHATSAPP_VERIFY_TOKEN"),
  whatsappApiVersion: () => get("WHATSAPP_API_VERSION") ?? "v21.0",

  // Görev 6 — Google Calendar
  googleClientId: () => get("GOOGLE_CALENDAR_CLIENT_ID"),
  googleClientSecret: () => get("GOOGLE_CALENDAR_CLIENT_SECRET"),
  googleRefreshToken: () => get("GOOGLE_CALENDAR_REFRESH_TOKEN"),
  googleCalendarId: () => get("GOOGLE_CALENDAR_ID") ?? "primary",

  // Görev 7 — Embeddingit (RAG)
  embeddingProvider: () =>
    (get("EMBEDDING_PROVIDER") ?? "openai").toLowerCase() as "openai" | "voyage",
  openaiKey: () => get("OPENAI_API_KEY"),
  voyageKey: () => get("VOYAGE_API_KEY"),

  // Görev 8 — Automaatiot
  cronEnabled: () => (get("ENABLE_CRON") ?? "true") !== "false",
  appBaseUrl: () => get("APP_BASE_URL") ?? "http://localhost:3000",

  // Görev 9 — Sesli AI (Twilio-siirto)
  twilioSid: () => get("TWILIO_ACCOUNT_SID"),
  twilioAuthToken: () => get("TWILIO_AUTH_TOKEN"),
  twilioPhoneNumber: () => get("TWILIO_PHONE_NUMBER"),

  // Soniox'a geçildi — Deepgram/ElevenLabs tässä alla säilytetään
  // vertailua varten (ks. lib/voice/stt.ts + tts.ts), eivät enää käytössä.
  deepgramKey: () => get("DEEPGRAM_API_KEY"),
  elevenLabsKey: () => get("ELEVENLABS_API_KEY"),
  elevenLabsVoiceId: () => get("ELEVENLABS_VOICE_ID") ?? "21m00Tcm4TlvDq8ikWAM",

  // Sesli AI — Soniox (STT + TTS), oletusintegraatio Deepgram/ElevenLabsin tilalla.
  sonioxKey: () => get("SONIOX_API_KEY"),
  sonioxVoice: () => get("SONIOX_VOICE") ?? "Adrian",

  // Randevu bildirim sistemi GÖREV A — Resend (sähköposti-ilmoitukset).
  resendApiKey: () => get("RESEND_API_KEY"),
  resendFromEmail: () => get("RESEND_FROM_EMAIL") ?? "Vahti AI <onboarding@resend.dev>",

  // Tietokanta
  databaseUrl: () => get("DATABASE_URL"),

  // Tietojen säilytys (lib/retention.ts)
  dataRetentionMonths: () => {
    const n = Number(get("DATA_RETENTION_MONTHS"));
    return Number.isInteger(n) && n > 0 ? n : 24;
  },
  /**
   * "anonymize" (OLETUS) = nimi/yhteystiedot/viestit korvataan, rivi jää (tilastot ja
   * ajanvaraushistorian määrät säilyvät, ja virheen voi vielä huomata ennen kuin mitään
   * on peruuttamattomasti poistettu). "delete" = rivit poistetaan kokonaan.
   */
  dataRetentionMode: (): "anonymize" | "delete" =>
    get("DATA_RETENTION_MODE") === "delete" ? "delete" : "anonymize",
  /** Automaattinen säilytysajo node-cronilla — OLETUKSENA POIS; päälle vasta tuotannossa. */
  retentionCronEnabled: () => get("ENABLE_RETENTION_CRON") === "true",
  /** Ulkoisen ajastimen (esim. Vercel Cron) Bearer-token /api/admin/retention-reittiin. */
  cronSecret: () => get("CRON_SECRET"),

  /** Görev 5 — rahat takaisin -takuu /pricing-sivulla. Liiketoimintapäätös: OLETUKSENA POIS. */
  moneyBackGuaranteeEnabled: () => get("MONEY_BACK_GUARANTEE_ENABLED") === "true",
};

export type IntegrationName =
  | "anthropic"
  | "whatsapp"
  | "googleCalendar"
  | "embeddings"
  | "twilio"
  | "deepgram"
  | "elevenlabs"
  | "soniox"
  | "resend";

export function integrationStatus(): Record<IntegrationName, boolean> {
  return {
    anthropic: !!anthropicKey(),
    whatsapp: !!(env.whatsappToken() && env.whatsappPhoneId()),
    googleCalendar: !!(
      env.googleClientId() &&
      env.googleClientSecret() &&
      env.googleRefreshToken()
    ),
    embeddings:
      env.embeddingProvider() === "voyage"
        ? !!env.voyageKey()
        : !!env.openaiKey(),
    twilio: !!(env.twilioSid() && env.twilioAuthToken() && env.twilioPhoneNumber()),
    // Deepgram/ElevenLabs: säilytetty vertailua varten, eivät enää kytkettynä puhelinvirtaan.
    deepgram: !!env.deepgramKey(),
    elevenlabs: !!env.elevenLabsKey(),
    soniox: !!env.sonioxKey(),
    // Randevu bildirim sistemi GÖREV A.
    resend: !!env.resendApiKey(),
  };
}

/** Heitetään, kun oikeaa kutsua yritetään ilman avainta (kutsuja nappaa ja siirtyy mockiin). */
export class MissingKeyError extends Error {
  constructor(public integration: IntegrationName) {
    super(`Integraation "${integration}" API-avain puuttuu (.env)`);
    this.name = "MissingKeyError";
  }
}
