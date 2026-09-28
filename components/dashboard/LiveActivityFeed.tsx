"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { timeAgo } from "@/lib/format";

export type ActivityType = "appointment" | "lead" | "missed_call";
export type ActivityRow = {
  id: string;
  tip: ActivityType;
  aika: string;
  kuka: string;
  mita: string;
};

/**
 * Randevu bildirim sistemi GÖREV B/C — pollaa /api/dashboard/activity
 * 10–15 sekunnin välein ja korostaa uudet rivit hetkeksi. Käytetään sekä
 * Yleiskatsauksen "Viimeisimmät tapahtumat" -korttina (variant="full")
 * että Puhelut-/Liidiputki-sivujen pienenä reaaliaikaiswidgettinä
 * (variant="compact").
 */
export function LiveActivityFeed({
  initialRows,
  initialBackend,
  types,
  variant = "full",
  pollMs = 12000,
}: {
  initialRows: ActivityRow[];
  initialBackend: "db" | "mock";
  types?: ActivityType[];
  variant?: "full" | "compact";
  pollMs?: number;
}) {
  const t = useTranslations("Notifications");
  const locale = useLocale();
  const [rows, setRows] = useState(initialRows);
  const [backend, setBackend] = useState(initialBackend);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const knownIds = useRef(new Set(initialRows.map((r) => r.id)));

  useEffect(() => {
    let cancelled = false;
    const qs = types?.length ? `?types=${types.join(",")}&limit=8` : "?limit=8";

    async function poll() {
      try {
        const res = await fetch(`/api/dashboard/activity${qs}`, { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { rows: ActivityRow[]; backend: "db" | "mock" };

        const fresh = data.rows.filter((r) => !knownIds.current.has(r.id));
        if (fresh.length > 0) {
          setNewIds(new Set(fresh.map((r) => r.id)));
          setTimeout(() => setNewIds(new Set()), 4000);
        }
        data.rows.forEach((r) => knownIds.current.add(r.id));

        setRows(data.rows);
        setBackend(data.backend);
      } catch {
        // hiljainen epäonnistuminen — yritetään uudelleen seuraavalla kierroksella
      }
    }

    const id = setInterval(poll, pollMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [types, pollMs]);

  return (
    <div className={variant === "compact" ? "live-feed live-feed--compact" : "live-feed"}>
      <div className="live-feed__head">
        <span className="live-dot" aria-hidden />
        <span>{t("liveLabel")}</span>
        {backend === "mock" && <span className="pill pill--muted">{t("mockNote")}</span>}
      </div>

      {rows.length === 0 && <div className="dash-page-sub">{t("empty")}</div>}

      {rows.map((r) => (
        <div
          className={`activity-item ${newIds.has(r.id) ? "activity-item--new" : ""}`}
          key={r.id}
        >
          <span>{r.mita}</span>
          <span className="activity-item__meta">
            {r.kuka} · {timeAgo(r.aika, locale)}
          </span>
        </div>
      ))}
    </div>
  );
}
