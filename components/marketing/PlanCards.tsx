"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  ANNUAL_DISCOUNT_PCT,
  PLAN_ORDER,
  POPULAR_PLAN,
  annualMonthlyEquivalentEur,
  annualPriceEur,
  type PlanId,
} from "@/lib/pricing";

type Billing = "monthly" | "annual";

/** 4 pakettikorttia (/pricing-sivun yläosa) + kuukausi/vuosi-laskutuksen valinta (Görev 5). */
export function PlanCards() {
  const t = useTranslations("Pricing");
  const locale = useLocale();
  const [billing, setBilling] = useState<Billing>("monthly");

  const cap = (p: PlanId) => `${p[0].toUpperCase()}${p.slice(1)}`;
  const eur = (n: number) =>
    new Intl.NumberFormat(locale === "en" ? "en-IE" : "fi-FI", {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 0,
    }).format(n);

  return (
    <>
      <div className="mkt-billing" role="radiogroup" aria-label={t("billingLabel")}>
        {(["monthly", "annual"] as const).map((b) => (
          <button
            key={b}
            type="button"
            role="radio"
            aria-checked={billing === b}
            className={`mkt-billing__opt ${billing === b ? "is-active" : ""}`}
            onClick={() => setBilling(b)}
          >
            {b === "monthly" ? t("billingMonthly") : t("billingAnnual")}
            {b === "annual" && (
              <span className="mkt-billing__save">{t("billingSave", { pct: ANNUAL_DISCOUNT_PCT })}</span>
            )}
          </button>
        ))}
      </div>

      <div className="mkt-plan-cards">
        {PLAN_ORDER.map((p) => {
          const popular = p === POPULAR_PLAN;
          const annualMonthly = annualMonthlyEquivalentEur(p);
          const annualTotal = annualPriceEur(p);
          const showAnnual = billing === "annual" && annualMonthly !== null && annualTotal !== null;
          return (
            <div key={p} className={`mkt-plan-card ${popular ? "is-popular" : ""}`}>
              {popular && <span className="mkt-pill-popular">{t("popular")}</span>}
              <div className="mkt-plan-card__name">{t(`plan${cap(p)}` as "planEssential")}</div>
              <div className="mkt-plan-card__price">
                {showAnnual ? eur(annualMonthly) : t(`price${cap(p)}` as "priceEssential")}
                {p !== "enterprise" && <span className="mkt-plan__per"> {t("perMonth")}</span>}
              </div>
              {showAnnual && (
                <div className="mkt-plan-card__billed">{t("billedAnnually", { total: eur(annualTotal) })}</div>
              )}
              <p className="mkt-plan-card__desc">{t(`desc${cap(p)}` as "descEssential")}</p>
              {p === "enterprise" ? (
                <a href="#contact" className="mkt-btn mkt-btn--light">
                  {t("ctaEnterprise")}
                </a>
              ) : (
                <Link
                  href={{ pathname: "/signup", query: { plan: p, billing } }}
                  className={`mkt-btn ${popular ? "mkt-btn--primary" : "mkt-btn--light"}`}
                >
                  {t("cta")}
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
