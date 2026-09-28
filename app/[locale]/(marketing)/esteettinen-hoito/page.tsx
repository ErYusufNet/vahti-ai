import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { IndustryLandingPage } from "@/components/marketing/IndustryLandingPage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Aesthetic");
  return { title: `${t("eyebrow")} · Vahti AI`, description: t("subtitle") };
}

/** GÖREV F — /[locale]/esteettinen-hoito : estetiikkaklinikoiden iniş sayfası */
export default function AestheticPage() {
  return <IndustryLandingPage ns="Aesthetic" />;
}
