import { getLocale, getTranslations } from "next-intl/server";
import { impactStats } from "@/lib/mock/data";
import styles from "./ImpactStats.module.css";

/**
 * GÖREV C — neljän ison luvun tilastonauha. Määritelty kerran ja käytetään
 * sekä hallintapaneelissa (/dashboard/overview) että markkinointisivuilla
 * (/for-clinics). Tyylit ovat CSS-moduulissa, koska kumpikaan sivupohjan
 * tyylitiedosto (dashboard.css / marketing.css) ei lataudu toisella puolella.
 */
export async function ImpactStats({
  variant = "dashboard",
}: {
  variant?: "dashboard" | "marketing";
}) {
  const t = await getTranslations("ImpactStats");
  const locale = await getLocale();
  const oneDecimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent", signDisplay: "exceptZero" });

  const items = [
    { value: `${oneDecimal.format(impactStats.leadToBookingGrowth)}x`, label: t("growthLabel"), sub: t("growthSub") },
    { value: percent.format(impactStats.noShowChange), label: t("noShowLabel"), sub: t("noShowSub") },
    { value: `${integer.format(impactStats.monthlyConversations)}+`, label: t("conversationsLabel"), sub: t("conversationsSub") },
    { value: t("paybackValue", { days: impactStats.paybackDays }), label: t("paybackLabel"), sub: t("paybackSub") },
  ];

  return (
    <section className={`${styles.strip} ${styles[variant]}`} aria-label={t("ariaLabel")}>
      {items.map((it) => (
        <div className={styles.item} key={it.label}>
          <div className={styles.value}>{it.value}</div>
          <div className={styles.label}>{it.label}</div>
          <div className={styles.sub}>{it.sub}</div>
        </div>
      ))}
    </section>
  );
}
