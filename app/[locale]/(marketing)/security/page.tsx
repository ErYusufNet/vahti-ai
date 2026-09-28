import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/Reveal";
import {
  IconShieldCheck,
  IconServerEu,
  IconFileCheck,
  IconBellAlert,
  IconUserCheck,
  IconLock,
} from "@/components/marketing/icons";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Security");
  return { title: `${t("eyebrow")} · Vahti AI`, description: t("subtitle") };
}

/** GÖREV A — /[locale]/security : luottamus- ja tietoturvasivu. */
export default async function SecurityPage() {
  const t = await getTranslations("Security");

  const badges = [
    { Icon: IconShieldCheck, title: t("badge1Title"), desc: t("badge1Desc") },
    { Icon: IconServerEu, title: t("badge2Title"), desc: t("badge2Desc") },
    { Icon: IconFileCheck, title: t("badge3Title"), desc: t("badge3Desc") },
    { Icon: IconBellAlert, title: t("badge4Title"), desc: t("badge4Desc") },
    { Icon: IconUserCheck, title: t("badge5Title"), desc: t("badge5Desc") },
    { Icon: IconLock, title: t("badge6Title"), desc: t("badge6Desc") },
  ];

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

      {/* Rozet/ikon grid'i */}
      <section className="mkt-section">
        <div className="mkt-shell">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("badgesTitle")}</h2>
          </Reveal>
          <div className="mkt-cards mkt-cards--3">
            {badges.map(({ Icon, title, desc }, i) => (
              <Reveal key={title} delay={i * 70} className="mkt-card">
                <div className="mkt-card__icon">
                  <Icon />
                </div>
                <h3>{title}</h3>
                <p>{desc}</p>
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
          <p
            className="mkt-section__sub"
            style={{ marginTop: "1.6rem", fontSize: "0.82rem" }}
          >
            {t("disclaimer")}
          </p>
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
