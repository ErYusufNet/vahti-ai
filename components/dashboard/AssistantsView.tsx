"use client";

import { useState, type ComponentType, type SVGProps } from "react";
import { useTranslations, useLocale } from "next-intl";
import type { Workflow } from "@/lib/mock/data";
import { IMPLEMENTED_WORKFLOWS } from "@/lib/mock/data";
import type { AssistantId, AssistantWithStats } from "@/lib/assistants";
import { qualityLevel } from "@/lib/quality-score";
import { timeAgo } from "@/lib/format";
import {
  IconHeadset,
  IconBolt,
  IconRepeatArrows,
  IconSunrise,
  IconCalendar,
  IconStar,
  IconClipboard,
  IconHeartPulse,
  IconBell,
} from "./icons";

type RunResult = {
  workflowNimi: string;
  dryRun: boolean;
  backend: "db" | "mock";
  matched: { kohde: string; syy: string; kanava: string; toimitus?: string }[];
  sent: number;
  note?: string;
};

const ICONS: Record<AssistantId, ComponentType<SVGProps<SVGSVGElement>>> = {
  vastaanotto: IconHeadset,
  pikavastaus: IconBolt,
  seuranta: IconRepeatArrows,
  heratys: IconSunrise,
  ajanhallinta: IconCalendar,
  esivalmistelu: IconClipboard,
  jalkihoito: IconHeartPulse,
  arvostelut: IconStar,
  kontrollikutsu: IconBell,
};

/**
 * GÖREV A/B — AI-avustajakortit. Jokainen kortti näyttää tunnusluvut,
 * laatupisteet ja taustalla olevat työnkulut (kuivaharjoitus / aja nyt,
 * sama /api/workflows/[id]/run kuin ennen).
 */
export function AssistantsView({
  assistants,
  workflows,
}: {
  assistants: AssistantWithStats[];
  workflows: Workflow[];
}) {
  const t = useTranslations("Workflows");
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale);
  const pf = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, RunResult>>({});

  async function run(id: string, dryRun: boolean) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/workflows/${id}/run${dryRun ? "?dryRun=true" : ""}`, {
        method: "POST",
      });
      const json: RunResult = await res.json();
      setResult((r) => ({ ...r, [id]: json }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="todo-box">
        <strong>{t("engineTitle")}:</strong> {t("engineBody")}
      </div>

      <div className="assistant-grid">
        {assistants.map((a) => {
          const Icon = ICONS[a.id];
          const flows = a.workflowIds
            .map((id) => workflows.find((w) => w.id === id))
            .filter((w): w is Workflow => !!w);
          const active = a.alwaysOn || flows.some((w) => w.tila === "aktiivinen");
          const level = qualityLevel(a.qualityScore);
          const highlight = Object.fromEntries(
            Object.entries(a.highlight).map(([k, v]) => [k, nf.format(v)]),
          );

          return (
            <article className="card assistant-card" key={a.id}>
              <header className="assistant-card__head">
                <span className="assistant-card__icon" aria-hidden>
                  <Icon width={20} height={20} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <h2 className="assistant-card__name">{t(`${a.id}Name`)}</h2>
                  <div className="assistant-card__role">{t(`${a.id}Role`)}</div>
                </div>
                {!a.noStats && (
                  <span
                    className={`quality-badge quality-badge--${level}`}
                    title={t("qualityHint")}
                  >
                    {a.qualityScore}
                    <small>{t("qualityLabel")}</small>
                  </span>
                )}
              </header>

              <p className="assistant-card__desc">{t(`${a.id}Desc`)}</p>

              {a.noStats ? (
                <p className="assistant-flow__note">{t("noStatsYet")}</p>
              ) : (
              <dl className="assistant-card__metrics">
                <div>
                  <dt>{t("metricConversations")}</dt>
                  <dd>{nf.format(a.conversations)}</dd>
                </div>
                <div>
                  <dt>{t("metricAppointments")}</dt>
                  <dd>{nf.format(a.appointments)}</dd>
                </div>
                <div>
                  <dt>{t("metricConversion")}</dt>
                  <dd>{pf.format(a.conversionRate)} %</dd>
                </div>
              </dl>
              )}

              <div className="assistant-card__highlight">
                <span className={`pill ${active ? "pill--ok" : "pill--muted"}`}>
                  {a.alwaysOn
                    ? t("statusAlwaysOn")
                    : active
                      ? t("statusAktiivinen")
                      : t("statusLuonnos")}
                </span>
                <span>{t(`${a.id}Highlight`, highlight)}</span>
              </div>

              {flows.length > 0 && (
                <div className="assistant-card__flows">
                  <div className="assistant-card__flows-title">{t("automationsTitle")}</div>
                  {flows.map((w) => {
                    const impl = IMPLEMENTED_WORKFLOWS.has(w.id);
                    const r = result[w.id];
                    return (
                      <div key={w.id} className="assistant-flow">
                        <div className="assistant-flow__row">
                          <div style={{ minWidth: 0 }}>
                            <strong>{t(`flow_${w.id}`)}</strong>
                            {!impl && (
                              <span className="pill" style={{ marginLeft: 6 }}>
                                TODO
                              </span>
                            )}
                            <div className="assistant-flow__meta">
                              {t("trigger")}: {t(`trigger_${w.id}`)} · {nf.format(w.ajokerrat)}{" "}
                              {t("runs")} ·{" "}
                              {w.viimeinenAjo ? timeAgo(w.viimeinenAjo, locale) : t("never")}
                            </div>
                          </div>
                          <div className="assistant-flow__actions">
                            <button
                              className="btn btn--ghost"
                              onClick={() => run(w.id, true)}
                              disabled={!impl || busyId === w.id}
                            >
                              {t("dryRun")}
                            </button>
                            <button
                              className="btn"
                              onClick={() => run(w.id, false)}
                              disabled={!impl || busyId === w.id}
                            >
                              {t("runNow")}
                            </button>
                          </div>
                        </div>
                        {r && (
                          <div className="assistant-flow__result">
                            <strong>
                              {r.matched.length} {t("matched")}
                            </strong>
                            {" · "}
                            {r.dryRun ? t("wasDryRun") : `${r.sent} ${t("sent")}`}
                            {" · "}
                            <span className="pill">{r.backend}</span>
                            {r.matched.length > 0 && (
                              <ul>
                                {r.matched.slice(0, 8).map((m, i) => (
                                  <li key={i}>
                                    {m.kohde} — <em>{m.syy}</em> ({m.kanava}
                                    {m.toimitus ? ` → ${m.toimitus}` : ""})
                                  </li>
                                ))}
                              </ul>
                            )}
                            {r.note && <div className="assistant-flow__note">{r.note}</div>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="assistant-footnote">{t("metricsFootnote")}</p>
    </>
  );
}
