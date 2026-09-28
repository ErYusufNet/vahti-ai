import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { SecurityPage } from "@/components/marketing/SecurityPage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Security");
  return { title: `${t("eyebrow")} · Vahti AI`, description: t("subtitle") };
}

/** /en/security — suomeksi sama sivu on /fi/tietoturva. */
export default async function Page() {
  const locale = await getLocale();
  if (locale === "fi") redirect({ href: "/tietoturva", locale });
  return <SecurityPage />;
}
