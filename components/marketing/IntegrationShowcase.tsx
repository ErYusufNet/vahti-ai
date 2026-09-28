import { getTranslations } from "next-intl/server";

/**
 * Integraatiovitriini: ryhmitelty rozettiruudukko. VAIN visuaalinen —
 * ei integraatiokoodia. `live: true` = kanava toimii jo koodissa
 * (lib/integrations/whatsapp.ts, lib/voice/twilio.ts) → "Käytössä";
 * muut "Pian saatavilla".
 *
 * Lista on rajattu järjestelmiin, joita Suomen markkinoilla oikeasti
 * käytetään (ei esim. Dentally/Pabau/Fresha/Salesforce). Oikeita logoja ei
 * käytetä (tavaramerkit) — tilalla neutraali kirjainmonogrammi.
 */
type GroupKey = "finnish" | "messaging" | "calendar" | "crm" | "automation";

type Item = { name: string; mono: string; live?: boolean };

const GROUPS: { key: GroupKey; items: Item[] }[] = [
  {
    key: "finnish",
    items: [
      { name: "Nordhealth", mono: "Nh" },
      { name: "Diarium", mono: "Di" },
      { name: "Lifecare", mono: "Lc" },
      { name: "Vitec", mono: "Vi" },
    ],
  },
  {
    key: "messaging",
    items: [
      { name: "WhatsApp", mono: "Wa", live: true },
      { name: "Instagram DM", mono: "Ig" },
      { name: "Telegram", mono: "Tg" },
      { name: "Slack", mono: "Sl" },
      { name: "Twilio", mono: "Tw", live: true },
    ],
  },
  {
    key: "calendar",
    items: [
      { name: "Google Calendar", mono: "GC" },
      { name: "Calendly", mono: "Ca" },
    ],
  },
  {
    key: "crm",
    items: [
      { name: "HubSpot", mono: "Hs" },
      { name: "Pipedrive", mono: "Pd" },
      { name: "Google Ads", mono: "GA" },
    ],
  },
  {
    key: "automation",
    items: [
      { name: "Zapier", mono: "Za" },
      { name: "Make", mono: "Mk" },
      { name: "Webhook API", mono: "{ }" },
      { name: "Notion", mono: "No" },
      { name: "Airtable", mono: "At" },
    ],
  },
];

export async function IntegrationShowcase() {
  const t = await getTranslations("Integrations");

  return (
    <div className="mkt-intg">
      {GROUPS.map((g) => (
        <section
          key={g.key}
          className={`mkt-intg__group ${g.key === "finnish" ? "mkt-intg__group--featured" : ""}`}
          aria-labelledby={`intg-${g.key}`}
        >
          <h3 id={`intg-${g.key}`} className="mkt-intg__group-title">
            {t(`group_${g.key}`)}
          </h3>
          <ul className="mkt-intg__grid">
            {g.items.map((it) => (
              <li key={it.name} className={`mkt-intg__badge ${it.live ? "is-live" : ""}`}>
                <span className="mkt-intg__mono" aria-hidden>
                  {it.mono}
                </span>
                <span className="mkt-intg__name">{it.name}</span>
                <span className={`mkt-intg__tag ${it.live ? "mkt-intg__tag--live" : ""}`}>
                  {it.live ? t("live") : t("soon")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mkt-intg__note">{t("note")}</p>
    </div>
  );
}
