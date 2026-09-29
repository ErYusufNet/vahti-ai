import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { isDbAvailable } from "@/lib/db";
import { formatFiDateTime } from "@/lib/format";

const PAGE_SIZE = 200;
/** scripts/log-manual-db-access.js kirjaa suorat tietokantapääsyt tällä path-arvolla. */
const MANUAL_PATH = "manual:cli";

/**
 * /[locale]/admin/access-log — ylläpitäjän pääsyhistoria (vain superadmin, ks. layout).
 * Suodatus klinikan mukaan (?klinik=<id>), jotta klinikalle voidaan näyttää
 * "kuka tietojamme katsoi" -historia. Sivu näyttää vain lokin (ei potilastietoja),
 * joten sen katselua ei kirjata erikseen.
 */
export default async function AccessLogPage({
  searchParams,
}: {
  searchParams: Promise<{ klinik?: string }>;
}) {
  const t = await getTranslations("AdminAccessLog");
  const { klinik } = await searchParams;

  if (!(await isDbAvailable())) {
    return (
      <div>
        <h1 className="dash-page-title">{t("title")}</h1>
        <div className="notice">{t("noDb")}</div>
      </div>
    );
  }

  const [clinics, rows] = await Promise.all([
    prisma.klinik.findMany({ orderBy: { ad: "asc" }, select: { id: true, ad: true } }),
    prisma.adminAccessLog.findMany({
      where: klinik ? { klinikId: klinik } : undefined,
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      include: { klinik: { select: { ad: true } } },
    }),
  ]);

  return (
    <div>
      <h1 className="dash-page-title">{t("title")}</h1>
      <p className="dash-page-sub">{t("subtitle")}</p>

      <form method="get" style={{ display: "flex", gap: ".6rem", alignItems: "center", margin: "1rem 0" }}>
        <label htmlFor="klinik" style={{ fontSize: ".88rem" }}>
          {t("filterClinic")}
        </label>
        <select id="klinik" name="klinik" defaultValue={klinik ?? ""}>
          <option value="">{t("allClinics")}</option>
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.ad}
            </option>
          ))}
        </select>
        <button type="submit" className="pill pill--accent">
          {t("filter")}
        </button>
      </form>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>{t("colTime")}</th>
              <th>{t("colClinic")}</th>
              <th>{t("colAction")}</th>
              <th>{t("colReason")}</th>
              <th>{t("colWho")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} style={{ color: "var(--muted)", fontSize: ".88rem" }}>
                  {t("empty")}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: "nowrap" }}>{formatFiDateTime(r.createdAt)}</td>
                <td>
                  {r.klinikId ? (r.klinik?.ad ?? t("deletedClinic")) : <span className="pill pill--muted">{t("allClinics")}</span>}
                </td>
                <td>
                  <code style={{ fontSize: ".8rem" }}>{r.action}</code>
                  <div style={{ fontSize: ".75rem", color: "var(--muted)" }}>
                    {r.path === MANUAL_PATH ? <span className="pill pill--warn">{t("manualEntry")}</span> : r.path}
                  </div>
                </td>
                <td>{r.reason ?? <span style={{ color: "var(--muted)" }}>{t("noReason")}</span>}</td>
                <td style={{ fontSize: ".85rem" }}>{r.superadminEmail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === PAGE_SIZE && (
        <p className="dash-page-sub" style={{ marginTop: ".8rem" }}>
          {t("truncated", { count: PAGE_SIZE })}
        </p>
      )}
    </div>
  );
}
