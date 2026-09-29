import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { withDb } from "@/lib/db";
import { CancelAppointmentForm } from "./CancelAppointmentForm";
import "../../../(marketing)/marketing.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CancelAppointment");
  // Henkilökohtainen linkki: ei hakukoneisiin.
  return { title: `${t("title")} · Vahti AI`, robots: { index: false, follow: false } };
}

/**
 * /[locale]/randevu/peru/:id — potilaan oma peruutussivu (linkki vahvistus-SMS:ssä).
 * EI vaadi kirjautumista. Näyttää vain hoidon, ajan ja klinikan nimen — ei potilaan
 * nimeä eikä numeroa. Itse peruutus vaatii numeron 4 viimeistä numeroa, ja se
 * tarkistetaan palvelimella (/api/public/appointments/:id/cancel).
 */
export default async function CancelAppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations("CancelAppointment");
  const locale = await getLocale();

  const appt = await withDb(
    (db) =>
      db.appointment.findUnique({
        where: { id },
        select: { tila: true, alkaa: true, palvelu: true, klinik: { select: { ad: true } } },
      }),
    null,
    "cancelPage",
  );
  const valid = !!appt && (appt.tila === "varattu" || appt.tila === "jonosta") && appt.alkaa > new Date();

  const when = appt
    ? new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fi-FI", {
        timeZone: "Europe/Helsinki",
        weekday: "long",
        day: "numeric",
        month: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(appt.alkaa)
    : "";

  return (
    <div className="mkt mkt-cancel">
      <main className="mkt-shell mkt-shell--narrow">
        <div className="mkt-card mkt-cancel__card">
          <div className="mkt-cancel__brand">
            <span className="mkt-brand__dot" aria-hidden />
            Vahti AI
          </div>
          <h1>{t("title")}</h1>

          {!valid || !appt ? (
            <p className="mkt-cancel__notice">{t("notValid")}</p>
          ) : (
            <>
              <dl className="mkt-cancel__details">
                <dt>{t("clinic")}</dt>
                <dd>{appt.klinik.ad}</dd>
                <dt>{t("service")}</dt>
                <dd>{appt.palvelu}</dd>
                <dt>{t("time")}</dt>
                <dd>{when}</dd>
              </dl>
              <CancelAppointmentForm
                appointmentId={id}
                labels={{
                  last4Label: t("last4Label"),
                  last4Hint: t("last4Hint"),
                  continue: t("continue"),
                  confirmQuestion: t("confirmQuestion"),
                  confirm: t("confirm"),
                  back: t("back"),
                  cancelling: t("cancelling"),
                  success: t("success"),
                  errInvalid: t("errInvalid"),
                  errNotFound: t("errNotFound"),
                  errRateLimited: t("errRateLimited"),
                  errGeneric: t("errGeneric"),
                }}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
