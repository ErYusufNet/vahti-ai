import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Reveal } from "@/components/marketing/Reveal";
import { LostRevenueCalculator } from "@/components/marketing/LostRevenueCalculator";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Calculator");
  return { title: `${t("title")} · Vahti AI`, description: t("lead") };
}

/** Görev 3 — /[locale]/calculator: julkinen tulonmenetyslaskuri. */
export default async function CalculatorPage() {
  const t = await getTranslations("Calculator");

  return (
    <>
      <section className="mkt-hero mkt-hero--short">
        <div className="mkt-hero__grid" aria-hidden />
        <span className="mkt-orb mkt-orb--1" aria-hidden />
        <div className="mkt-shell mkt-hero__body mkt-hero__body--short">
          <span className="mkt-eyebrow" style={{ color: "var(--accent-2)" }}>
            {t("eyebrow")}
          </span>
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.8rem)" }}>{t("title")}</h1>
          <p className="mkt-hero__sub">{t("lead")}</p>
        </div>
      </section>

      <section className="mkt-section mkt-calc">
        <div className="mkt-shell">
          <Reveal>
            <LostRevenueCalculator />
          </Reveal>
        </div>
      </section>
    </>
  );
}
