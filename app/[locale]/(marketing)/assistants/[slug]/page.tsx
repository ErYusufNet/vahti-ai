import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/Reveal";
import { ASSISTANT_SLUGS, isAssistantSlug } from "@/lib/assistant-slugs";

type Props = { params: Promise<{ locale: string; slug: string }> };
type FaqItem = { q: string; a: string };

/** Esirenderöidään jokainen avustaja; muut slugit → 404. */
export function generateStaticParams() {
  return ASSISTANT_SLUGS.map((slug) => ({ slug }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isAssistantSlug(slug)) return {};
  const t = await getTranslations({ locale, namespace: "AssistantPages" });
  return { title: `${t(`items.${slug}.name`)} · Vahti AI`, description: t(`items.${slug}.tagline`) };
}

/** Görev 4 — /[locale]/assistants/[slug]: avustajan esittely ilman vahvistamattomia lukuja. */
export default async function AssistantPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isAssistantSlug(slug)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("AssistantPages");
  const k = `items.${slug}` as const;

  const features = t.raw(`${k}.features`) as string[];
  const steps = t.raw(`${k}.steps`) as string[];
  const escalation = t.raw(`${k}.escalation`) as string[];
  const faq = t.raw(`${k}.faq`) as FaqItem[];
  const others = ASSISTANT_SLUGS.filter((s) => s !== slug);

  return (
    <>
      <section className="mkt-hero mkt-hero--short">
        <div className="mkt-hero__grid" aria-hidden />
        <span className="mkt-orb mkt-orb--1" aria-hidden />
        <div className="mkt-shell mkt-hero__body mkt-hero__body--short">
          <span className="mkt-eyebrow" style={{ color: "var(--accent-2)" }}>
            {t("eyebrow")}
          </span>
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.8rem)" }}>{t(`${k}.name`)}</h1>
          <p className="mkt-hero__sub">{t(`${k}.tagline`)}</p>
        </div>
      </section>

      <section className="mkt-section">
        <div className="mkt-shell mkt-asst">
          <Reveal className="mkt-asst__block">
            <h2>{t("featuresTitle")}</h2>
            <ul className="mkt-asst__list">
              {features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </Reveal>

          <Reveal className="mkt-asst__block">
            <h2>{t("stepsTitle")}</h2>
            <ol className="mkt-asst__steps">
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </Reveal>

          <Reveal className="mkt-asst__block">
            <h2>{t("escalationTitle")}</h2>
            <ul className="mkt-asst__list">
              {escalation.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Reveal>

          <Reveal className="mkt-asst__block mkt-asst__block--note">
            <h2>{t("complianceTitle")}</h2>
            <p>{t(`${k}.compliance`)}</p>
            <p className="mkt-asst__muted">{t("commonCompliance")}</p>
          </Reveal>

          <Reveal className="mkt-asst__block">
            <h2>{t("faqTitle")}</h2>
            <dl className="mkt-asst__faq">
              {faq.map((f) => (
                <div key={f.q}>
                  <dt>{f.q}</dt>
                  <dd>{f.a}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </section>

      <section className="mkt-section" style={{ background: "#eef2f7" }}>
        <div className="mkt-shell">
          <Reveal className="mkt-section__head mkt-section__head--center">
            <h2>{t("ctaTitle")}</h2>
            <p className="mkt-section__sub">{t("ctaSub")}</p>
            <Link href="/demo" className="mkt-btn mkt-btn--primary" style={{ marginTop: "1rem" }}>
              {t("cta")}
            </Link>
          </Reveal>
          <nav aria-label={t("otherTitle")} className="mkt-asst__others">
            <h3>{t("otherTitle")}</h3>
            <ul>
              {others.map((s) => (
                <li key={s}>
                  <Link href={`/assistants/${s}`}>{t(`items.${s}.name`)}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>
    </>
  );
}
