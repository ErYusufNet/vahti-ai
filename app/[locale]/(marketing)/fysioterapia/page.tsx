import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { IndustryLandingPage } from "@/components/marketing/IndustryLandingPage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Physio");
  return { title: `${t("eyebrow")} · Vahti AI`, description: t("subtitle") };
}

/** GÖREV F — /[locale]/fysioterapia : fysioterapiaklinikoiden iniş sayfası */
export default function PhysioPage() {
  return <IndustryLandingPage ns="Physio" />;
}
