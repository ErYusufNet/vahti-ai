import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/Reveal";
import { ASSISTANT_SLUGS } from "@/lib/assistant-slugs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AssistantPages");
  return { title: `${t("indexTitle")} · Vahti AI`, description: t("indexLead") };
}

/** Görev 4 — /[locale]/assistants: kaikki avustajat korteilla. */
export default async function AssistantsIndexPage() {
  const t = await getTranslations("AssistantPages");
  return (
    <>
      <section className="mkt-hero mkt-hero--short">
        <div className="mkt-hero__grid" aria-hidden />
        <span className="mkt-orb mkt-orb--1" aria-hidden />
        <div className="mkt-shell mkt-hero__body mkt-hero__body--short">
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.8rem)" }}>{t("indexTitle")}</h1>
          <p className="mkt-hero__sub">{t("indexLead")}</p>
        </div>
      </section>
      <section className="mkt-section">
        <div className="mkt-shell">
          <div className="mkt-cards mkt-asst__cards">
            {ASSISTANT_SLUGS.map((s, i) => (
              <Reveal key={s} delay={(i % 3) * 80} className="mkt-card">
                <h3>{t(`items.${s}.name`)}</h3>
                <p>{t(`items.${s}.tagline`)}</p>
                <p style={{ marginTop: ".8rem" }}>
                  <Link href={`/assistants/${s}`}>{t("readMore")}</Link>
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
