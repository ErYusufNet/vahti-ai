import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/Reveal";
import { IntegrationShowcase } from "@/components/marketing/IntegrationShowcase";
import { ACTIVE_INTEGRATIONS } from "@/lib/integrations-catalog";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Integrations");
  return { title: `${t("pageTitle")} · Vahti AI`, description: t("pageLead") };
}

/** Görev 4 — /[locale]/integrations: vain toteutetut "Aktiivinen", muut "Tulossa". */
export default async function IntegrationsPage() {
  const t = await getTranslations("Integrations");
  return (
    <>
      <section className="mkt-hero mkt-hero--short">
        <div className="mkt-hero__grid" aria-hidden />
        <span className="mkt-orb mkt-orb--1" aria-hidden />
        <div className="mkt-shell mkt-hero__body mkt-hero__body--short">
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.8rem)" }}>{t("pageTitle")}</h1>
          <p className="mkt-hero__sub">{t("pageLead")}</p>
        </div>
      </section>

      <section className="mkt-section">
        <div className="mkt-shell">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("activeTitle")}</h2>
            <p className="mkt-section__sub">{t("activeSub")}</p>
          </Reveal>
          <div className="mkt-cards mkt-asst__cards">
            {ACTIVE_INTEGRATIONS.map((it, i) => (
              <Reveal key={it.id} delay={(i % 3) * 80} className="mkt-card">
                <span className="mkt-intg__tag mkt-intg__tag--live">{t("live")}</span>
                <h3 style={{ marginTop: ".6rem" }}>{t.has(`name_${it.id}`) ? t(`name_${it.id}`) : it.name}</h3>
                <p>{t(`desc_${it.id}`)}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-section" style={{ background: "#eef2f7" }}>
        <div className="mkt-shell">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("allTitle")}</h2>
            <p className="mkt-section__sub">{t("fallbackNote")}</p>
          </Reveal>
          <IntegrationShowcase />
          <p style={{ textAlign: "center", marginTop: "1.5rem" }}>
            <Link href="/contact" className="mkt-btn mkt-btn--primary">
              {t("requestCta")}
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
