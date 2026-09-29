"use client";

import { useState, type FormEvent } from "react";

type Labels = {
  last4Label: string;
  last4Hint: string;
  continue: string;
  confirmQuestion: string;
  confirm: string;
  back: string;
  cancelling: string;
  success: string;
  errInvalid: string;
  errNotFound: string;
  errRateLimited: string;
  errGeneric: string;
};

/**
 * Kaksi vaihetta: 1) numeron 4 viimeistä numeroa, 2) "Haluatko varmasti perua?".
 * Numeroa EI tarkisteta selaimessa (se vaatisi oikean vastauksen lähettämistä
 * selaimelle) — palvelin tarkistaa sen vasta lopullisessa peruutuspyynnössä.
 */
export function CancelAppointmentForm({ appointmentId, labels }: { appointmentId: string; labels: Labels }) {
  const [step, setStep] = useState<"enter" | "confirm" | "sending" | "done" | "closed">("enter");
  const [last4, setLast4] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onContinue = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(last4)) return;
    setError(null);
    setStep("confirm");
  };

  const onConfirm = async () => {
    setStep("sending");
    try {
      const res = await fetch(`/api/public/appointments/${encodeURIComponent(appointmentId)}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phoneLast4: last4 }),
      });
      if (res.ok) {
        setStep("done");
        return;
      }
      if (res.status === 404) {
        setError(labels.errNotFound);
        setStep("closed");
        return;
      }
      setError(res.status === 429 ? labels.errRateLimited : res.status === 400 ? labels.errInvalid : labels.errGeneric);
      setLast4("");
      setStep("enter");
    } catch {
      setError(labels.errGeneric);
      setStep("confirm");
    }
  };

  if (step === "done") return <p className="mkt-cancel__notice mkt-cancel__notice--ok" role="status">{labels.success}</p>;
  if (step === "closed") return <p className="mkt-cancel__notice" role="alert">{error}</p>;

  return (
    <div className="mkt-cancel__form">
      {error && (
        <p className="mkt-cancel__error" role="alert">
          {error}
        </p>
      )}

      {step === "enter" ? (
        <form onSubmit={onContinue}>
          <label htmlFor="last4">{labels.last4Label}</label>
          <input
            id="last4"
            name="last4"
            inputMode="numeric"
            autoComplete="off"
            pattern="\d{4}"
            maxLength={4}
            required
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
            aria-describedby="last4-hint"
          />
          <p id="last4-hint" className="mkt-cancel__hint">
            {labels.last4Hint}
          </p>
          <button type="submit" className="mkt-btn mkt-btn--primary" disabled={last4.length !== 4}>
            {labels.continue}
          </button>
        </form>
      ) : (
        <div>
          <p className="mkt-cancel__question">{labels.confirmQuestion}</p>
          <div className="mkt-cancel__actions">
            <button type="button" className="mkt-btn mkt-btn--danger" onClick={onConfirm} disabled={step === "sending"}>
              {step === "sending" ? labels.cancelling : labels.confirm}
            </button>
            <button type="button" className="mkt-btn mkt-cancel__back" onClick={() => setStep("enter")} disabled={step === "sending"}>
              {labels.back}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
