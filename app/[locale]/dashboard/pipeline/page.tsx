import { getTranslations } from "next-intl/server";
import { PipelineBoard } from "@/components/dashboard/PipelineBoard";
import { leads } from "@/lib/mock/data";
import { listRecentActivity } from "@/lib/activity";
import { LiveActivityFeed } from "@/components/dashboard/LiveActivityFeed";

/**
 * Görev 4 — /dashboard/pipeline: sürükle-bırak kanban.
 *
 * Randevu bildirim sistemi GÖREV B: DB-pohjainen "Uusimmat ajanvaraukset ja
 * liidit" -widget kanbanin yläpuolella, pollaa 12 s välein.
 */
export default async function PipelinePage() {
  const t = await getTranslations("Pipeline");
  const tn = await getTranslations("Notifications");
  const { rows, backend } = await listRecentActivity({
    types: ["appointment", "lead"],
    limit: 8,
  });

  return (
    <div>
      <h1 className="dash-page-title">{t("title")}</h1>
      <p className="dash-page-sub">
        {t("subtitle")} · <span style={{ fontSize: ".85em" }}>{t("resetHint")}</span>
      </p>

      <div className="section-title" style={{ fontSize: "0.85rem" }}>
        {tn("pipelineFeedTitle")}
      </div>
      <LiveActivityFeed
        initialRows={rows}
        initialBackend={backend}
        types={["appointment", "lead"]}
        variant="compact"
      />

      <PipelineBoard leads={leads} />
    </div>
  );
}
