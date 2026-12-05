"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export const CURRENCIES = ["EUR", "SEK", "NOK", "DKK"] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Kaava (ei kustannuksia): kuukausittaiset liidit × (tavoite-% − nykyinen-%) × keskitulo.
 * Negatiivinen ero → 0 (laskuri ei näytä "tappiota" parantamisesta).
 */
export function lostRevenue(input: { leads: number; currentPct: number; targetPct: number; avgRevenue: number }) {
  const gapPct = Math.max(0, input.targetPct - input.currentPct);
  const extraPatients = input.leads * (gapPct / 100);
  const monthly = extraPatients * input.avgRevenue;
  return { gapPct, extraPatients, monthly, yearly: monthly * 12 };
}

const clamp = (n: number, min: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min);

/** Görev 3 — julkinen tulonmenetyslaskuri (/calculator). */
export function LostRevenueCalculator() {
  const t = useTranslations("Calculator");
  const locale = useLocale();
  const [leads, setLeads] = useState("120");
  const [current, setCurrent] = useState("20");
  const [target, setTarget] = useState("30");
  const [avg, setAvg] = useState("250");
  const [currency, setCurrency] = useState<Currency>("EUR");

  const r = useMemo(
    () =>
      lostRevenue({
        leads: clamp(Number(leads), 0, 100_000),
        currentPct: clamp(Number(current), 0, 100),
        targetPct: clamp(Number(target), 0, 100),
        avgRevenue: clamp(Number(avg), 0, 1_000_000),
      }),
    [leads, current, target, avg],
  );

  const intlLocale = locale === "en" ? "en-GB" : "fi-FI";
  const money = (n: number) =>
    new Intl.NumberFormat(intlLocale, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  const num = (n: number) => new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 1 }).format(n);

  const fields: { id: string; label: string; value: string; set: (v: string) => void; max: number; suffix?: string }[] = [
    { id: "calc-leads", label: t("leadsLabel"), value: leads, set: setLeads, max: 100_000 },
    { id: "calc-current", label: t("currentLabel"), value: current, set: setCurrent, max: 100, suffix: "%" },
    { id: "calc-target", label: t("targetLabel"), value: target, set: setTarget, max: 100, suffix: "%" },
    { id: "calc-avg", label: t("avgLabel"), value: avg, set: setAvg, max: 1_000_000, suffix: currency },
  ];

  return (
    <div className="mkt-calc__panel">
      <div>
        {fields.map((f) => (
          <div className="mkt-field" key={f.id}>
            <label htmlFor={f.id}>{f.label}</label>
            <div className="mkt-field__row">
              <input
                id={f.id}
                className="mkt-input"
                type="number"
                inputMode="decimal"
                min={0}
                max={f.max}
                value={f.value}
                onChange={(e) => f.set(e.target.value)}
              />
              {f.suffix && <span className="mkt-field__val">{f.suffix}</span>}
            </div>
          </div>
        ))}
        <div className="mkt-field">
          <label htmlFor="calc-currency">{t("currencyLabel")}</label>
          <select
            id="calc-currency"
            className="mkt-input"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as Currency)}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mkt-calc__result" aria-live="polite">
        <div className="mkt-calc__result-label">{t("monthlyLabel")}</div>
        <div className="mkt-calc__big">{money(r.monthly)}</div>

        <div className="mkt-calc__result-label" style={{ marginTop: "1.1rem" }}>
          {t("yearlyLabel")}
        </div>
        <div className="mkt-calc__yearly" style={{ fontSize: "1.4rem" }}>
          {money(r.yearly)}
        </div>

        <div className="mkt-calc__result-label" style={{ marginTop: "1.1rem" }}>
          {t("patientsLabel")}
        </div>
        <div className="mkt-calc__yearly" style={{ fontSize: "1.4rem" }}>
          {num(r.extraPatients)}
        </div>

        {Number(target) <= Number(current) && <p className="mkt-calc__note">{t("targetNotAbove")}</p>}

        <Link href="/demo" className="mkt-btn mkt-btn--primary" style={{ marginTop: "1.3rem" }}>
          {t("cta")}
        </Link>
      </div>

      <div className="mkt-calc__note" style={{ gridColumn: "1 / -1" }}>
        <p>
          <strong>{t("formulaTitle")}:</strong> {t("formula")}
        </p>
        <p role="note" style={{ marginTop: ".5rem" }}>
          {t("disclaimer")}
        </p>
      </div>
    </div>
  );
}
