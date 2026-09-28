import { getTranslations } from "next-intl/server";
import { AssistantsView } from "@/components/dashboard/AssistantsView";
import { workflows } from "@/lib/mock/data";
import { listAssistants } from "@/lib/assistants";

/**
 * GÖREV A — /dashboard/workflows = "AI-avustajat". Aiemmat työnkulut
 * ryhmitelty kuuden avustajan alle (lib/assistants.ts); jokaisen avustajan
 * kortilta voi edelleen ajaa sen työnkulut (lib/workflows/runner.ts).
 */
export default async function WorkflowsPage() {
  const t = await getTranslations("Workflows");
  return (
    <div>
      <h1 className="dash-page-title">{t("title")}</h1>
      <p className="dash-page-sub">{t("subtitle")}</p>
      <AssistantsView assistants={listAssistants()} workflows={workflows} />
    </div>
  );
}
