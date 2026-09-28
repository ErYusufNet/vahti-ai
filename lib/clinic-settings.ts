/**
 * Randevu bildirim sistemi GÖREV A/D — klinikan ilmoitusasetukset
 * (notificationEmail, notificationPhone). Sama DB/mock-kaksoistila kuin
 * lib/callbacks.ts:ssä.
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { clinic as MOCK_CLINIC } from "@/lib/mock/data";

export type NotificationSettings = {
  notificationEmail: string | null;
  notificationPhone: string | null;
  /** Mihin sähköposti-ilmoitus todellisuudessa menisi juuri nyt (kenttä tai klinikan pääsähköposti). */
  effectiveEmail: string;
};

export async function getNotificationSettings(): Promise<NotificationSettings> {
  if (await isDbAvailable()) {
    const row = await withDb(
      async (db) => {
        const k = await db.klinik.findFirst();
        if (!k) return null;
        return {
          notificationEmail: k.notificationEmail,
          notificationPhone: k.notificationPhone,
          effectiveEmail: k.notificationEmail || k.email,
        };
      },
      null,
      "getNotificationSettings",
    );
    if (row) return row;
  }
  return {
    notificationEmail: null,
    notificationPhone: null,
    effectiveEmail: MOCK_CLINIC.email,
  };
}

export async function saveNotificationSettings(input: {
  notificationEmail: string | null;
  notificationPhone: string | null;
}): Promise<{ ok: boolean; backend: "db" | "mock" }> {
  return withDb<{ ok: boolean; backend: "db" | "mock" }>(
    async (db) => {
      let k = await db.klinik.findFirst();
      k ??= await db.klinik.create({
        data: { ad: MOCK_CLINIC.ad, email: MOCK_CLINIC.email },
      });
      await db.klinik.update({
        where: { id: k.id },
        data: {
          notificationEmail: input.notificationEmail,
          notificationPhone: input.notificationPhone,
        },
      });
      return { ok: true, backend: "db" };
    },
    { ok: false, backend: "mock" },
    "saveNotificationSettings",
  );
}
