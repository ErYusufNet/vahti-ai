import { getTranslations } from "next-intl/server";
import { INTEGRATION_GROUPS } from "@/lib/integrations-catalog";

/**
 * Integraatiovitriini: ryhmitelty ruudukko. Tila tulee yhdestä lähteestä
 * (lib/integrations-catalog.ts): "Aktiivinen" vain toteutetuille integraatioille,
 * muut "Tulossa".
 */
export async function IntegrationShowcase() {
  const t = await getTranslations("Integrations");

  return (
    <div className="mkt-intg">
      {INTEGRATION_GROUPS.map((g) => (
        <section
          key={g.key}
          className={`mkt-intg__group ${g.key === "messaging" ? "mkt-intg__group--featured" : ""}`}
          aria-labelledby={`intg-${g.key}`}
        >
          <h3 id={`intg-${g.key}`} className="mkt-intg__group-title">
            {t(`group_${g.key}`)}
          </h3>
          <ul className="mkt-intg__grid">
            {g.items.map((it) => {
              const live = it.state === "active";
              return (
                <li key={it.id} className={`mkt-intg__badge ${live ? "is-live" : ""}`}>
                  <span className="mkt-intg__mono" aria-hidden>
                    {it.mono}
                  </span>
                  <span className="mkt-intg__name">{t.has(`name_${it.id}`) ? t(`name_${it.id}`) : it.name}</span>
                  <span className={`mkt-intg__tag ${live ? "mkt-intg__tag--live" : ""}`}>
                    {live ? t("live") : t("soon")}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="mkt-intg__note">{t("note")}</p>
    </div>
  );
}
