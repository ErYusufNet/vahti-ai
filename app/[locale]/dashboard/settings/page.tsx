import { getTranslations } from "next-intl/server";
import { clinic, users } from "@/lib/mock/data";
import { integrationStatus, env } from "@/lib/env";
import { isDbAvailable } from "@/lib/db";
import { getBackupNumber, assigneeCounts } from "@/lib/callbacks";
import { getMonthlyUsage } from "@/lib/usage";
import { getCareSettings, getNotificationSettings } from "@/lib/clinic-settings";
import { listCareTemplates } from "@/lib/care-templates";
import { CareSettingsForm } from "@/components/dashboard/CareSettingsForm";
import { CareTemplatesManager } from "@/components/dashboard/CareTemplatesManager";
import { ShareLinkCard } from "@/components/dashboard/ShareLinkCard";
import { BackupNumberForm } from "@/components/dashboard/BackupNumberForm";
import { NotificationSettingsForm } from "@/components/dashboard/NotificationSettingsForm";
import { SettingsTabs } from "@/components/dashboard/SettingsTabs";
import { UsageMeter } from "@/components/dashboard/UsageMeter";

/** Asetukset — klinikan tiedot ja tiimi (mock, lukutila). */
export default async function SettingsPage() {
  const t = await getTranslations("Settings");

  const fields = [
    { label: t("fieldName"), value: clinic.ad },
    { label: t("fieldEmail"), value: clinic.email },
    { label: t("fieldPhone"), value: clinic.telefon },
    { label: t("fieldCity"), value: clinic.sehir },
    { label: t("fieldCountry"), value: clinic.ulke },
    { label: t("fieldSector"), value: clinic.sektor },
    { label: t("fieldAiLanguage"), value: clinic.aiDili },
    { label: t("fieldTimezone"), value: clinic.saatDilimi },
    { label: t("fieldPlan"), value: clinic.plan },
  ];

  const st = integrationStatus();
  const integrations: { name: string; live: boolean; task: string }[] = [
    { name: "PostgreSQL / Prisma", live: await isDbAvailable(), task: "1,5,7,8,9" },
    { name: "Claude (Anthropic)", live: st.anthropic, task: "2" },
    { name: "WhatsApp Cloud API", live: st.whatsapp, task: "5" },
    { name: "Google Calendar", live: st.googleCalendar, task: "6" },
    { name: "Embeddings (RAG)", live: st.embeddings, task: "7" },
    { name: "Twilio (puhelut)", live: st.twilio, task: "9" },
    { name: "Soniox (STT + TTS)", live: st.soniox, task: "9" },
    { name: "Resend (ajanvarausilmoitukset)", live: st.resend, task: "Bildirim A" },
    // Säilytetty vertailua varten — eivät enää kytkettynä puhelinvirtaan.
    { name: "Deepgram (STT, ei käytössä)", live: st.deepgram, task: "9" },
    { name: "ElevenLabs (TTS, ei käytössä)", live: st.elevenlabs, task: "9" },
  ];

  const backupNumber = await getBackupNumber();
  const dbUp = await isDbAvailable();
  const cbCounts = await assigneeCounts();
  const usage = await getMonthlyUsage();
  const notifySettings = await getNotificationSettings();
  const careSettings = await getCareSettings();
  const { templates: careTemplates } = await listCareTemplates();

  const roleLabel = (r: string) =>
    r === "omistaja"
      ? t("roleOmistaja")
      : r === "vastaanotto"
        ? t("roleVastaanotto")
        : t("roleHoitaja");

  const generalTab = (
    <>
      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <div className="section-title">{t("generalTitle")}</div>
        <div className="form-grid">
          {fields.map((f) => (
            <div className="field" key={f.label}>
              <label>{f.label}</label>
              <input defaultValue={f.value} readOnly />
            </div>
          ))}
        </div>
      </div>

      {/* GÖREV B — jaettava puhelulinkki + QR */}
      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <div className="section-title">{t("shareTitle")}</div>
        <p className="dash-page-sub">{t("shareSub")}</p>
        <ShareLinkCard slug={clinic.slug} baseUrl={env.appBaseUrl()} />
      </div>

      {/* GÖREV C — PSTN-varayhteys */}
      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <div className="section-title">{t("backupTitle")}</div>
        <p className="dash-page-sub">{t("backupSub")}</p>
        <BackupNumberForm
          initial={backupNumber ?? ""}
          canSave={dbUp}
          twilioConfigured={integrationStatus().twilio}
        />
      </div>

      {/* Randevu bildirim sistemi GÖREV A/D — ilmoitussähköposti + SMS */}
      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <div className="section-title">{t("notifyTitle")}</div>
        <p className="dash-page-sub">{t("notifySub")}</p>
        <NotificationSettingsForm
          initialEmail={notifySettings.notificationEmail ?? ""}
          initialPhone={notifySettings.notificationPhone ?? ""}
          canSave={dbUp}
          resendConfigured={st.resend}
          smsConfigured={st.twilio}
        />
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden", marginBottom: "1.2rem" }}>
        <div style={{ padding: "1rem 1.1rem 0" }}>
          <div className="section-title">{t("integrationsTitle")}</div>
          <p className="dash-page-sub">{t("integrationsSub")}</p>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>{t("colIntegration")}</th>
              <th>{t("colTask")}</th>
              <th>{t("colMode")}</th>
            </tr>
          </thead>
          <tbody>
            {integrations.map((i) => (
              <tr key={i.name}>
                <td>{i.name}</td>
                <td style={{ color: "var(--muted)" }}>Görev {i.task}</td>
                <td>
                  <span className={`pill ${i.live ? "pill--ok" : "pill--warn"}`}>
                    {i.live ? t("modeLive") : t("modeDemo")}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!st.soniox && (
          <div className="notice" style={{ margin: "0 1.1rem 1rem" }}>
            {t("voiceNotConfigured")}
          </div>
        )}
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "1rem 1.1rem 0" }}>
          <div className="section-title">{t("teamTitle")}</div>
          <p className="dash-page-sub">{t("teamRoutingNote")}</p>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>{t("colMember")}</th>
              <th>{t("colEmail")}</th>
              <th>{t("colRole")}</th>
              <th>{t("colCallbacks")}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.ad}</td>
                <td>{u.email}</td>
                <td>
                  <span className="pill">{roleLabel(u.rol)}</span>
                </td>
                <td>{cbCounts[u.ad] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );

  // Görev 2 — hoitopolun avustajat: arvostelulinkki, ajoitus, kontrollikutsu, hoito-ohjeet.
  const assistantsTab = (
    <>
      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <div className="section-title">{t("careTitle")}</div>
        <p className="dash-page-sub">{t("careSub")}</p>
        <CareSettingsForm initial={careSettings} canSave={dbUp} />
      </div>
      <div className="card">
        <div className="section-title">{t("careTplTitle")}</div>
        <p className="dash-page-sub">{t("careTplSub")}</p>
        <CareTemplatesManager initial={careTemplates} />
      </div>
    </>
  );

  const usageTab = (
    <div className="card">
      <div className="section-title">{t("usageTitle")}</div>
      <p className="dash-page-sub">
        {t("usagePlanLabel")}: <strong>{fields.find((f) => f.label === t("fieldPlan"))?.value}</strong>
        {usage.backend === "mock" && ` · ${t("usageMockNote")}`}
      </p>

      <div style={{ marginTop: "1.2rem" }}>
        <UsageMeter
          label={t("usageVoiceLabel")}
          used={usage.voiceMinutes}
          unit={t("usageMinutesUnit")}
          limit={usage.voiceLimit}
          pct={usage.voicePct}
          unlimitedLabel={t("usageUnlimited")}
        />
        <UsageMeter
          label={t("usageWhatsappLabel")}
          used={usage.whatsappMessages}
          unit={t("usageMessagesUnit")}
          limit={usage.whatsappLimit}
          pct={usage.whatsappPct}
          unlimitedLabel={t("usageUnlimited")}
        />
      </div>
    </div>
  );

  return (
    <div>
      <h1 className="dash-page-title">{t("title")}</h1>
      <p className="dash-page-sub">{t("subtitle")}</p>

      <div className="notice" style={{ marginBottom: "1.2rem" }}>
        {t("readonlyNotice")}
      </div>

      <SettingsTabs
        tabs={[
          { id: "general", label: t("tabGeneral"), content: generalTab },
          { id: "assistants", label: t("tabAssistants"), content: assistantsTab },
          { id: "usage", label: t("tabUsage"), content: usageTab },
        ]}
      />
    </div>
  );
}
