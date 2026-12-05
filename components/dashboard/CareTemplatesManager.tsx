"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { CareTemplate, CareTemplateType } from "@/lib/care-templates";

/**
 * Görev 2 — klinikan hoito-ohjeet. Uusi ohje tallentuu hyväksymättömänä;
 * Esivalmistelu- ja Jälkihoito-avustajat lähettävät vain hyväksyttyjä ohjeita.
 */
export function CareTemplatesManager({ initial }: { initial: CareTemplate[] }) {
  const t = useTranslations("Settings");
  const [items, setItems] = useState(initial);
  const [tyyppi, setTyyppi] = useState<CareTemplateType>("esivalmistelu");
  const [palvelu, setPalvelu] = useState("");
  const [ohje, setOhje] = useState("");
  const [paivat, setPaivat] = useState("1, 3, 7");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(url: string, init: RequestInit): Promise<Response | null> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { headers: { "content-type": "application/json" }, ...init });
      if (!res.ok) throw new Error(String(res.status));
      return res;
    } catch {
      setError(t("careTplError"));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const days = paivat
      .split(/[,\s]+/)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    const res = await call("/api/settings/care-templates", {
      method: "POST",
      body: JSON.stringify({ tyyppi, palvelu, ohje, paivat: tyyppi === "jalkihoito" ? days : [] }),
    });
    const json = res ? ((await res.json()) as { template?: CareTemplate }) : null;
    if (json?.template) {
      setItems((xs) => [...xs, json.template!]);
      setPalvelu("");
      setOhje("");
    }
  }

  async function approve(id: string, approved: boolean) {
    const res = await call(`/api/settings/care-templates/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ approved }),
    });
    if (res) setItems((xs) => xs.map((x) => (x.id === id ? { ...x, hyvaksytty: approved } : x)));
  }

  async function remove(id: string) {
    const res = await call(`/api/settings/care-templates/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res) setItems((xs) => xs.filter((x) => x.id !== id));
  }

  return (
    <div>
      {items.length === 0 ? (
        <p className="dash-page-sub">{t("careTplEmpty")}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("careTplColType")}</th>
                <th>{t("careTplColService")}</th>
                <th>{t("careTplColText")}</th>
                <th>{t("careTplColStatus")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.id}>
                  <td>{x.tyyppi === "jalkihoito" ? t("careTplTypeAftercare") : t("careTplTypePrep")}</td>
                  <td>
                    {x.palvelu === "*" ? t("careTplAllServices") : x.palvelu}
                    {x.tyyppi === "jalkihoito" && x.paivat.length > 0 && (
                      <div style={{ color: "var(--muted)", fontSize: ".8rem" }}>
                        {t("careTplDays")}: {x.paivat.join(", ")}
                      </div>
                    )}
                  </td>
                  <td style={{ maxWidth: 360, whiteSpace: "pre-wrap" }}>{x.ohje}</td>
                  <td>
                    <span className={`pill ${x.hyvaksytty ? "pill--ok" : "pill--warn"}`}>
                      {x.hyvaksytty ? t("careTplApproved") : t("careTplPending")}
                    </span>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn btn--ghost" disabled={busy} onClick={() => approve(x.id, !x.hyvaksytty)}>
                      {x.hyvaksytty ? t("careTplRevoke") : t("careTplApprove")}
                    </button>{" "}
                    <button className="btn btn--ghost" disabled={busy} onClick={() => remove(x.id)}>
                      {t("careTplDelete")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="section-title" style={{ marginTop: "1.2rem" }}>
        {t("careTplAddTitle")}
      </div>
      <div className="form-grid" style={{ maxWidth: 640 }}>
        <div className="field">
          <label htmlFor="tpl-type">{t("careTplColType")}</label>
          <select
            id="tpl-type"
            value={tyyppi}
            onChange={(e) => setTyyppi(e.target.value === "jalkihoito" ? "jalkihoito" : "esivalmistelu")}
          >
            <option value="esivalmistelu">{t("careTplTypePrep")}</option>
            <option value="jalkihoito">{t("careTplTypeAftercare")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="tpl-service">{t("careTplColService")}</label>
          <input id="tpl-service" value={palvelu} onChange={(e) => setPalvelu(e.target.value)} placeholder={t("careTplServicePh")} />
        </div>
        <div className="field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="tpl-text">{t("careTplColText")}</label>
          <textarea id="tpl-text" rows={4} value={ohje} onChange={(e) => setOhje(e.target.value)} />
        </div>
        {tyyppi === "jalkihoito" && (
          <div className="field">
            <label htmlFor="tpl-days">{t("careTplDays")}</label>
            <input id="tpl-days" value={paivat} onChange={(e) => setPaivat(e.target.value)} />
          </div>
        )}
        <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" disabled={busy || !palvelu.trim() || !ohje.trim()} onClick={add}>
            {t("careTplAdd")}
          </button>
          {error && (
            <span className="notice" role="alert" style={{ margin: 0 }}>
              {error}
            </span>
          )}
        </div>
        <p className="dash-page-sub" style={{ gridColumn: "1 / -1" }}>
          {t("careTplApprovalNote")}
        </p>
      </div>
    </div>
  );
}
