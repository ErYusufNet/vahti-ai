"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

/** Randevu bildirim sistemi GÖREV A/D — ilmoitussähköposti + -puhelinnumero. */
export function NotificationSettingsForm({
  initialEmail,
  initialPhone,
  canSave,
  resendConfigured,
  smsConfigured,
}: {
  initialEmail: string;
  initialPhone: string;
  canSave: boolean;
  resendConfigured: boolean;
  smsConfigured: boolean;
}) {
  const t = useTranslations("Settings");
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState(initialPhone);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setSaved(false);
    try {
      await fetch("/api/settings/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, phone }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form-grid" style={{ maxWidth: 520 }}>
      <div className="field">
        <label>{t("notifyEmailLabel")}</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="vastaanotto@klinikka.fi"
            style={{ flex: 1 }}
          />
        </div>
      </div>
      <div className="field">
        <label>{t("notifyPhoneLabel")}</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+358 …"
            style={{ flex: 1 }}
          />
        </div>
      </div>

      <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 10 }}>
        <button className="btn" onClick={save} disabled={busy}>
          {busy ? "…" : t("notifySave")}
        </button>
        {saved && (
          <span className="notice notice--accent" style={{ margin: 0 }}>
            {canSave ? t("notifySaved") : t("notifyDemoNote")}
          </span>
        )}
      </div>

      <div style={{ gridColumn: "1 / -1" }}>
        <div className="notice" style={{ marginTop: 4 }}>
          {resendConfigured ? t("notifyEmailOn") : t("notifyEmailTodo")}
        </div>
        <div className="notice" style={{ marginTop: 8 }}>
          {smsConfigured ? t("notifySmsOn") : t("notifySmsTodo")}
        </div>
      </div>
    </div>
  );
}
