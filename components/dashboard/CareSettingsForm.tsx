"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { CareSettings } from "@/lib/clinic-settings";

/** Görev 2 — Arvostelut- ja Kontrollikutsu-avustajien asetukset. */
export function CareSettingsForm({ initial, canSave }: { initial: CareSettings; canSave: boolean }) {
  const t = useTranslations("Settings");
  const [url, setUrl] = useState(initial.googleReviewUrl ?? "");
  const [timing, setTiming] = useState(initial.arvosteluAjoitus);
  const [months, setMonths] = useState(String(initial.kontrollikutsuKk));
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setStatus("idle");
    try {
      const res = await fetch("/api/settings/care", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ googleReviewUrl: url, arvosteluAjoitus: timing, kontrollikutsuKk: Number(months) }),
      });
      setStatus(res.ok ? "saved" : "error");
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form-grid" style={{ maxWidth: 640 }}>
      <div className="field" style={{ gridColumn: "1 / -1" }}>
        <label htmlFor="care-review-url">{t("careReviewUrlLabel")}</label>
        <input
          id="care-review-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://g.page/r/…/review"
        />
        <small style={{ color: "var(--muted)" }}>{t("careReviewUrlHint")}</small>
      </div>
      <div className="field">
        <label htmlFor="care-review-timing">{t("careReviewTimingLabel")}</label>
        <select
          id="care-review-timing"
          value={timing}
          onChange={(e) => setTiming(e.target.value === "next_day" ? "next_day" : "same_day")}
        >
          <option value="same_day">{t("careReviewSameDay")}</option>
          <option value="next_day">{t("careReviewNextDay")}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="care-recall-months">{t("careRecallMonthsLabel")}</label>
        <input
          id="care-recall-months"
          type="number"
          min={1}
          max={60}
          value={months}
          onChange={(e) => setMonths(e.target.value)}
        />
      </div>
      <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button className="btn" onClick={save} disabled={busy}>
          {busy ? "…" : t("careSave")}
        </button>
        {status === "saved" && (
          <span className="notice notice--accent" style={{ margin: 0 }}>
            {canSave ? t("careSaved") : t("careDemoNote")}
          </span>
        )}
        {status === "error" && (
          <span className="notice" role="alert" style={{ margin: 0 }}>
            {t("careError")}
          </span>
        )}
      </div>
    </div>
  );
}
