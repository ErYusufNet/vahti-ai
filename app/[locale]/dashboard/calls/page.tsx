import { getTranslations } from "next-intl/server";
import { CallsView } from "@/components/dashboard/CallsView";
import { calls } from "@/lib/mock/data";
import { integrationStatus } from "@/lib/env";
import { listRecentActivity } from "@/lib/activity";
import { LiveActivityFeed } from "@/components/dashboard/LiveActivityFeed";

/**
 * Puhelut-näkymä. UI on valmis mock-datalla; oikea puhelu-/litterointiputki
 * (Twilio + Deepgram) on Görev 9 ja se on vain hahmoteltu (ks. lib/voice/).
 *
 * Randevu bildirim sistemi GÖREV B: oikeaa reaaliaikaisuutta tuo pieni
 * DB-pohjainen "Uusimmat ajanvaraukset" -widget alla olevan mock-listan
 * yläpuolella (pollaa /api/dashboard/activity 12 s välein).
 */
export default async function CallsPage() {
  const t = await getTranslations("Calls");
  const tn = await getTranslations("Notifications");
  const s = integrationStatus();
  const voiceLive = s.twilio && s.anthropic;
  const { rows, backend } = await listRecentActivity({
    types: ["appointment", "missed_call"],
    limit: 8,
  });

  return (
    <div>
      <h1 className="dash-page-title">{t("title")}</h1>
      <p className="dash-page-sub">{t("subtitle")}</p>

      <div className={`notice ${voiceLive ? "notice--accent" : ""}`} style={{ marginBottom: "1rem" }}>
        {t("voiceStatus", {
          twilio: s.twilio ? "✓" : "✗",
          deepgram: s.deepgram ? "✓ Deepgram" : "Twilio STT",
          tts: s.elevenlabs ? "✓ ElevenLabs" : "Twilio Say",
        })}
      </div>

      <div className="section-title" style={{ fontSize: "0.85rem" }}>
        {tn("callsFeedTitle")}
      </div>
      <LiveActivityFeed
        initialRows={rows}
        initialBackend={backend}
        types={["appointment", "missed_call"]}
        variant="compact"
      />

      <CallsView calls={calls} />
    </div>
  );
}
