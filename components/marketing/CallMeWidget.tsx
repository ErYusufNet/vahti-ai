"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

const COUNTRY_CODES = ["+358", "+46", "+372", "+44", "+1"];

type Status = "idle" | "sending" | "sent" | "error" | "mock";

/**
 * GÖREV I — "Soita minulle" -demo. Jos Twilio on kytketty (.env), lomake
 * käynnistää oikean lähtevän puhelun /api/voice-demo/call-me kautta.
 * Muuten (oletus tässä demossa) painike näyttää "Tulossa"-rozetin eikä
 * koskaan esitä toimivaa, mutta rikkinäistä virtaa.
 */
export function CallMeWidget({ configured }: { configured: boolean }) {
  const t = useTranslations("Landing.callMe");
  const [countryCode, setCountryCode] = useState(COUNTRY_CODES[0]);
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (!configured) {
      setStatus("mock");
      return;
    }

    const digits = phone.replace(/[^\d]/g, "");
    if (!digits) {
      setStatus("error");
      setErrorMsg(t("invalidPhone"));
      return;
    }

    setStatus("sending");
    setErrorMsg("");
    try {
      const res = await fetch("/api/voice-demo/call-me", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: `${countryCode}${digits}` }),
      });
      const data = await res.json();
      if (data.ok) {
        setStatus("sent");
      } else if (data.error === "rate-limited") {
        setStatus("error");
        setErrorMsg(t("errorRateLimit"));
      } else if (data.error === "invalid-phone") {
        setStatus("error");
        setErrorMsg(t("invalidPhone"));
      } else {
        setStatus("error");
        setErrorMsg(t("errorGeneric"));
      }
    } catch {
      setStatus("error");
      setErrorMsg(t("errorGeneric"));
    }
  }

  if (status === "sent") {
    return <div className="mkt-form__ok">{t("success")}</div>;
  }

  return (
    <form onSubmit={submit} className="mkt-callme">
      <div className="mkt-callme__row">
        <label className="mkt-callme__code">
          {t("countryCodeLabel")}
          <select
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            disabled={status === "sending"}
          >
            {COUNTRY_CODES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="mkt-callme__phone">
          {t("phoneLabel")}
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="40 123 4567"
            disabled={status === "sending"}
            required
          />
        </label>
      </div>

      <button
        type="submit"
        className="mkt-btn mkt-btn--primary mkt-callme__submit"
        disabled={status === "sending"}
      >
        {status === "sending" ? t("sending") : t("cta")}
        {!configured && <span className="mkt-callme__soon">{t("comingSoonBadge")}</span>}
      </button>

      {status === "mock" && (
        <p className="mkt-callme__note mkt-callme__note--mock">
          {t("mockMessage")}{" "}
          <Link href="/contact" className="mkt-callme__link">
            {t("mockCta")} →
          </Link>
        </p>
      )}
      {status === "error" && (
        <p className="mkt-callme__note mkt-callme__note--error">{errorMsg}</p>
      )}
      {status !== "mock" && status !== "error" && (
        <p className="mkt-callme__note">{t("privacyNote")}</p>
      )}
    </form>
  );
}
