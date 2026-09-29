import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/Reveal";
import {
  IconServerEu,
  IconLock,
  IconUserCheck,
  IconArchive,
  IconFileCheck,
  IconCheck,
  IconShieldCheck,
} from "@/components/marketing/icons";

export const SECURITY_CONTACT_EMAIL = "hei@vahti.ai";

/**
 * Tilat: "live" = käytössä, "rollout" = rakennettu mutta ei vielä päällä
 * tuotannossa, "planned" = suunnitteilla, "progress" = sopimus valmisteilla.
 * PIDÄ AJAN TASALLA: merkitse "live" vasta, kun asia on oikeasti käytössä
 * (ks. DEPLOYMENT.md). Alihankkijoiden DPA-tila vahvistetaan juridisesti.
 */
type Status = "live" | "rollout" | "planned" | "progress";

const SAFEGUARDS: { key: string; Icon: typeof IconLock; status: Status }[] = [
  { key: "eu", Icon: IconServerEu, status: "planned" },
  { key: "tls", Icon: IconLock, status: "live" },
  { key: "rbac", Icon: IconUserCheck, status: "live" },
  { key: "retention", Icon: IconArchive, status: "rollout" },
  { key: "audit", Icon: IconFileCheck, status: "live" },
  { key: "adminLog", Icon: IconShieldCheck, status: "live" },
];

/**
 * KAIKKI palvelut, joille potilastietoja voi päätyä — yhteenvetolohkon lupaus
 * "ei muille kolmansille osapuolille" pitää paikkansa vain, jos lista on täydellinen.
 * Lisää tänne jokainen uusi integraatio, joka käsittelee potilas- tai viestidataa.
 * `optional` = käytössä vain, jos klinikka ottaa integraation käyttöön.
 */
const SUBPROCESSORS: { name: string; key: string; dpa: Status; optional?: boolean }[] = [
  { name: "Anthropic", key: "subAnthropicUse", dpa: "progress" },
  { name: "Twilio", key: "subTwilioUse", dpa: "progress" },
  { name: "Soniox", key: "subSonioxUse", dpa: "progress" },
  { name: "Meta (WhatsApp Business)", key: "subMetaUse", dpa: "progress", optional: true },
  { name: "Google (Calendar)", key: "subGoogleUse", dpa: "progress", optional: true },
  { name: "Resend", key: "subResendUse", dpa: "progress", optional: true },
  { name: "OpenAI / Voyage AI", key: "subEmbeddingsUse", dpa: "progress", optional: true },
  { name: "hostingName", key: "subHostingUse", dpa: "planned" },
];

const SUMMARY_POINTS = ["summary1", "summary2", "summary4", "summary3"] as const;

const STATUS_LABEL: Record<Status, string> = {
  live: "statusLive",
  rollout: "statusRollout",
  planned: "statusPlanned",
  progress: "statusInProgress",
};

/** Jaettu sisältö reiteille /[locale]/tietoturva (fi) ja /[locale]/security (en). */
export async function SecurityPage() {
  const t = await getTranslations("Security");
  const pill = (s: Status) => (
    <span className={`mkt-status mkt-status--${s}`}>{t(STATUS_LABEL[s])}</span>
  );

  return (
    <>
      {/* Hero */}
      <section className="mkt-hero mkt-hero--short">
        <div className="mkt-hero__grid" aria-hidden />
        <span className="mkt-orb mkt-orb--1" aria-hidden />
        <div className="mkt-shell mkt-hero__body mkt-hero__body--short">
          <span className="mkt-eyebrow" style={{ color: "var(--accent-2)" }}>
            {t("eyebrow")}
          </span>
          <h1 style={{ fontSize: "clamp(2rem, 4.5vw, 3rem)" }}>{t("title")}</h1>
          <p className="mkt-hero__sub">{t("subtitle")}</p>
        </div>
      </section>

      {/* Yhteenveto selkokielellä ennen teknisiä yksityiskohtia */}
      <section className="mkt-section mkt-section--tight">
        <div className="mkt-shell mkt-shell--narrow">
          <Reveal className="mkt-card mkt-security-summary">
            <h2>{t("summaryTitle")}</h2>
            <ul>
              {SUMMARY_POINTS.map((k) => (
                <li key={k}>
                  <IconCheck aria-hidden />
                  <span>{t(k)}</span>
                </li>
              ))}
            </ul>
            <p className="mkt-security-summary__contact">
              {t.rich("summaryContact", {
                email: (chunks) => <a href={`mailto:${SECURITY_CONTACT_EMAIL}`}>{chunks}</a>,
              })}
            </p>
          </Reveal>
        </div>
      </section>

      {/* Tekniset suojaukset + tila */}
      <section className="mkt-section">
        <div className="mkt-shell">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("badgesTitle")}</h2>
            <p className="mkt-section__sub">{t("badgesSubtitle")}</p>
          </Reveal>
          <div className="mkt-cards mkt-cards--3">
            {SAFEGUARDS.map(({ key, Icon, status }, i) => (
              <Reveal key={key} delay={i * 70} className="mkt-card">
                <div className="mkt-card__icon">
                  <Icon />
                </div>
                {pill(status)}
                <h3>{t(`${key}Title`)}</h3>
                <p>{t(`${key}Desc`)}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Rekisterinpitäjä vs. käsittelijä */}
      <section className="mkt-section" style={{ background: "#eef2f7" }}>
        <div className="mkt-shell mkt-shell--narrow">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("rolesTitle")}</h2>
            <p className="mkt-section__sub">{t("rolesSubtitle")}</p>
          </Reveal>
          <div className="mkt-cards mkt-cards--2">
            <Reveal className="mkt-card">
              <span className="mkt-pill-popular">{t("controllerTag")}</span>
              <h3>{t("controllerTitle")}</h3>
              <p>{t("controllerDesc")}</p>
            </Reveal>
            <Reveal delay={70} className="mkt-card">
              <span className="mkt-pill-popular" style={{ background: "var(--accent-2)" }}>
                {t("processorTag")}
              </span>
              <h3>{t("processorTitle")}</h3>
              <p>{t("processorDesc")}</p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Alihankkijat */}
      <section className="mkt-section">
        <div className="mkt-shell">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("subTitle")}</h2>
            <p className="mkt-section__sub">{t("subSubtitle")}</p>
          </Reveal>
          <div className="mkt-cards mkt-cards--3">
            {SUBPROCESSORS.map(({ name, key, dpa, optional }, i) => (
              <Reveal key={name} delay={(i % 3) * 70} className="mkt-card">
                <h3>{name === "hostingName" ? t("subHostingName") : name}</h3>
                <p>{t(key)}</p>
                {optional && <p className="mkt-subproc__optional">{t("subOptional")}</p>}
                <p className="mkt-subproc__dpa">
                  {t("subDpa")}: {pill(dpa)}
                </p>
              </Reveal>
            ))}
          </div>

          <Reveal className="mkt-card mkt-security-note">
            <h3>{t("noteTitle")}</h3>
            <p>
              {t.rich("noteDesc", {
                email: (chunks) => <a href={`mailto:${SECURITY_CONTACT_EMAIL}`}>{chunks}</a>,
              })}
            </p>
          </Reveal>
        </div>
      </section>

      {/* CTA-nauha */}
      <section className="mkt-band">
        <div className="mkt-shell mkt-band__inner">
          <div>
            <h2>{t("bandTitle")}</h2>
            <p>{t("bandDesc")}</p>
          </div>
          <Link href="/contact" className="mkt-btn mkt-btn--light">
            {t("bandCta")}
          </Link>
        </div>
      </section>
    </>
  );
}
