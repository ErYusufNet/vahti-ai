import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { IndustryLandingPage } from "@/components/marketing/IndustryLandingPage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("HairTransplant");
  return { title: `${t("eyebrow")} · Vahti AI`, description: t("subtitle") };
}

/** GÖREV F — /[locale]/hiussiirto : hiustensiirtoklinikoiden iniş sayfası */
export default function HairTransplantPage() {
  return <IndustryLandingPage ns="HairTransplant" />;
}
