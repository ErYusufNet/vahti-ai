"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ANY_SERVICE,
  simulateCancelAndFill,
  type AppointmentStatus,
  type CalendarAppointment,
  type FillResult,
  type WaitlistEntry,
} from "@/lib/waitlist-match";

const TZ = "Europe/Helsinki"; // sama aikavyöhyke palvelimella ja selaimessa → ei hydraatioeroja
const STEP_MS = 700;

const STATUS_PILL: Record<AppointmentStatus, string> = {
  varattu: "pill--accent",
  peruttu: "pill--warn",
  taytetty_jonosta: "pill--muted",
  jonosta: "pill--ok",
};

type Flow = { result: FillResult; step: number };

/**
 * GÖREV D — kalenteri + automaattinen jonotuslistan täyttö.
 * "Simuloi peruutus" → Ajanhallinta-avustaja etsii jonosta seuraavan sopivan
 * potilaan ja täyttää vapautuneen ajan. DB-tilassa muutos tallentuu
 * (/api/dashboard/appointments/[id]/cancel), mock-tilassa se simuloidaan.
 */
export function CalendarView({
  initialAppointments,
  initialWaitlist,
  backend,
}: {
  initialAppointments: CalendarAppointment[];
  initialWaitlist: WaitlistEntry[];
  backend: "db" | "mock";
}) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const [appointments, setAppointments] = useState(initialAppointments);
  const [waitlist, setWaitlist] = useState(initialWaitlist);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "numeric", timeZone: TZ });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  const dateTimeFmt = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });

  function apply(result: FillResult) {
    setAppointments((cur) => {
      const next = cur.map((a) => (a.id === result.cancelled.id ? result.cancelled : a));
      if (result.filled) {
        const i = next.findIndex((a) => a.id === result.cancelled.id);
        next.splice(i + 1, 0, result.filled);
      }
      return next;
    });
    if (result.entry) {
      setWaitlist((cur) => cur.map((w) => (w.id === result.entry!.id ? result.entry! : w)));
    }
  }

  async function cancel(appt: CalendarAppointment) {
    setError(null);
    setBusy(true);
    timers.current.forEach(clearTimeout);

    let result: FillResult | null = null;
    if (backend === "db") {
      try {
        const res = await fetch(`/api/dashboard/appointments/${appt.id}/cancel`, { method: "POST" });
        const json = await res.json();
        if (res.ok && json.backend === "db") result = json;
        else if (res.ok && json.backend === "mock") result = simulateCancelAndFill(appt, waitlist);
        else setError(json.error ?? t("error"));
      } catch {
        setError(t("error"));
      }
    } else {
      result = simulateCancelAndFill(appt, waitlist);
    }

    if (!result) {
      setBusy(false);
      return;
    }

    // Näytetään avustajan työ vaihe kerrallaan: peruttu → haetaan jonosta → täytetty.
    const final = result;
    setFlow({ result: final, step: 1 });
    timers.current = [
      setTimeout(() => setFlow({ result: final, step: 2 }), STEP_MS),
      setTimeout(() => {
        setFlow({ result: final, step: 3 });
        apply(final);
        setBusy(false);
      }, STEP_MS * 2),
    ];
  }

  // Päiväkohtainen ryhmittely (aikajärjestys säilyy).
  const days: { key: string; label: string; items: CalendarAppointment[] }[] = [];
  for (const a of appointments) {
    const label = dayFmt.format(new Date(a.alkaa));
    const last = days[days.length - 1];
    if (last && last.key === label) last.items.push(a);
    else days.push({ key: label, label, items: [a] });
  }

  const nameOf = (id?: string | null) => appointments.find((a) => a.id === id)?.potilaanNimi;
  const waiting = waitlist.filter((w) => w.tila === "odottaa").length;
  const f = flow?.result;

  return (
    <>
      <div className={`notice ${backend === "db" ? "notice--accent" : ""}`} style={{ marginBottom: "1rem" }}>
        {backend === "db" ? t("backendDb") : t("backendMock")}
      </div>

      {error && (
        <div className="notice" style={{ marginBottom: "1rem", color: "#b42318" }}>
          {error}
        </div>
      )}

      {flow && f && (
        <div className="card calendar-flow" aria-live="polite">
          <div className="section-title" style={{ marginBottom: "0.5rem" }}>
            {t("flowTitle")}
          </div>
          <ol className="calendar-flow__steps">
            <li className={flow.step >= 1 ? "is-done" : ""}>
              {t("flowStepCancelled", {
                name: f.cancelled.potilaanNimi,
                service: f.cancelled.palvelu,
                time: dateTimeFmt.format(new Date(f.cancelled.alkaa)),
              })}
            </li>
            <li className={flow.step >= 2 ? "is-done" : flow.step === 1 ? "is-active" : ""}>
              {flow.step < 2
                ? t("flowStepSearching")
                : f.entry
                  ? t("flowStepFound", {
                      name: f.entry.potilaanNimi,
                      reason: f.entry.palvelu === ANY_SERVICE ? t("reasonAny") : t("reasonSameService"),
                      priority: f.entry.prioriteetti,
                    })
                  : t("flowStepNoMatch")}
            </li>
            {f.entry && flow.step >= 2 && (
              <li className={flow.step >= 3 ? "is-done" : "is-active"}>
                {t("flowStepFilled", { name: f.entry.potilaanNimi })}
              </li>
            )}
          </ol>
        </div>
      )}

      <div className="calendar-layout">
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          {days.map((d) => (
            <section key={d.key}>
              <div className="calendar-day">{d.label}</div>
              <ul className="calendar-list">
                {d.items.map((a) => {
                  const replaced = a.tila === "taytetty_jonosta";
                  return (
                    <li key={a.id} className={`calendar-item calendar-item--${a.tila}`}>
                      <span className="calendar-item__time">{timeFmt.format(new Date(a.alkaa))}</span>
                      <div className="calendar-item__who">
                        <strong className={replaced || a.tila === "peruttu" ? "is-struck" : ""}>
                          {a.potilaanNimi}
                        </strong>
                        {replaced && nameOf(a.korvattuAjallaId) && (
                          <span className="calendar-item__arrow"> → {nameOf(a.korvattuAjallaId)}</span>
                        )}
                        <div className="calendar-item__service">{a.palvelu}</div>
                      </div>
                      <span className={`pill ${STATUS_PILL[a.tila]}`}>{t(`status_${a.tila}`)}</span>
                      <div className="calendar-item__action">
                        {a.tila === "varattu" || a.tila === "jonosta" ? (
                          <button
                            type="button"
                            className="btn btn--ghost"
                            onClick={() => cancel(a)}
                            disabled={busy}
                          >
                            {t("simulateCancel")}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <aside className="card">
          <div className="section-title" style={{ marginBottom: "0.2rem" }}>
            {t("waitlistTitle")}
          </div>
          <p className="calendar-waitlist__sub">{t("waitlistSub", { count: waiting })}</p>
          <ul className="calendar-waitlist">
            {waitlist.map((w) => (
              <li key={w.id} className={w.tila === "varattu" ? "is-booked" : ""}>
                <div className="calendar-waitlist__row">
                  <strong>{w.potilaanNimi}</strong>
                  <span className={`pill ${w.tila === "varattu" ? "pill--ok" : "pill--muted"}`}>
                    {w.tila === "varattu" ? t("waitlistBooked") : t("waitlistWaiting")}
                  </span>
                </div>
                <div className="calendar-waitlist__meta">
                  {w.palvelu === ANY_SERVICE ? t("anyService") : w.palvelu}
                  {w.toive ? ` · ${w.toive}` : ""}
                  {w.prioriteetti > 0 ? ` · ${t("priority", { priority: w.prioriteetti })}` : ""}
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}
