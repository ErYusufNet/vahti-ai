import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { SecurityPage } from "@/components/marketing/SecurityPage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Security");
  return { title: `${t("eyebrow")} · Vahti AI`, description: t("subtitle") };
}

/** /fi/tietoturva — englanniksi sama sivu on /en/security. */
export default async function Page() {
  const locale = await getLocale();
  if (locale !== "fi") redirect({ href: "/security", locale });
  return <SecurityPage />;
}
