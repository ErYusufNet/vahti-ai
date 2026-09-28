import { getTranslations } from "next-intl/server";
import { IconCheck, IconX } from "@/components/marketing/icons";

/** GÖREV D — "Ilman Vahti AI:ta" vs. "Vahti AI:n kanssa" -vertailu. */
export async function PainCompare() {
  const t = await getTranslations("Landing.compare");
  const rows = [1, 2, 3, 4, 5].map((n) => ({
    without: t(`without${n}` as "without1"),
    withVahti: t(`with${n}` as "with1"),
  }));

  return (
    <div className="mkt-compare">
      <div className="mkt-compare__col mkt-compare__col--without">
        <h3>{t("withoutTitle")}</h3>
        <ul>
          {rows.map((r) => (
            <li key={r.without}>
              <IconX aria-hidden />
              <span>{r.without}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mkt-compare__col mkt-compare__col--with">
        <h3>{t("withTitle")}</h3>
        <ul>
          {rows.map((r) => (
            <li key={r.withVahti}>
              <IconCheck aria-hidden />
              <span>{r.withVahti}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
