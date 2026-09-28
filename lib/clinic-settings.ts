/**
 * Randevu bildirim sistemi GÖREV A/D — klinikan ilmoitusasetukset
 * (notificationEmail, notificationPhone). Sama DB/mock-kaksoistila kuin
 * lib/callbacks.ts:ssä.
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { clinic as MOCK_CLINIC } from "@/lib/mock/data";
import { currentKlinikId } from "@/lib/authz";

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
        const id = await currentKlinikId();
        const k = id ? await db.klinik.findUnique({ where: { id } }) : null;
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

/** Tallentaa annetun klinikan asetukset (klinikId tulee kirjautuneelta käyttäjältä, ks. lib/authz.ts). */
export async function saveNotificationSettings(
  klinikId: string,
  input: {
    notificationEmail: string | null;
    notificationPhone: string | null;
  },
): Promise<{ ok: boolean; backend: "db" | "mock" }> {
  return withDb<{ ok: boolean; backend: "db" | "mock" }>(
    async (db) => {
      await db.klinik.update({
        where: { id: klinikId },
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
