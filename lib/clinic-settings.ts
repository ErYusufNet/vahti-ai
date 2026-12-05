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

// --- Görev 2: hoitopolun avustajien asetukset -------------------------------

export type CareSettings = {
  /** Sama Google-arvostelulinkki kaikille (Arvostelut-avustaja). */
  googleReviewUrl: string | null;
  /** "same_day" | "next_day" — milloin tyytyväisyyskysymys lähetetään. */
  arvosteluAjoitus: "same_day" | "next_day";
  /** Kontrollikutsu: kuukaudet viimeisestä käynnistä. */
  kontrollikutsuKk: number;
};

const MEM_CARE: CareSettings = { googleReviewUrl: null, arvosteluAjoitus: "same_day", kontrollikutsuKk: 12 };

export async function getCareSettings(): Promise<CareSettings> {
  if (await isDbAvailable()) {
    const row = await withDb(
      async (db) => {
        const id = await currentKlinikId();
        const k = id ? await db.klinik.findUnique({ where: { id } }) : null;
        if (!k) return null;
        return {
          googleReviewUrl: k.googleReviewUrl,
          arvosteluAjoitus: k.arvosteluAjoitus === "next_day" ? ("next_day" as const) : ("same_day" as const),
          kontrollikutsuKk: k.kontrollikutsuKk,
        };
      },
      null,
      "getCareSettings",
    );
    if (row) return row;
  }
  return { ...MEM_CARE };
}

/** Tarkistaa syötteen: linkin on oltava https-osoite, kuukaudet 1–60. */
export function parseCareSettings(body: unknown): CareSettings | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const url = String(b.googleReviewUrl ?? "").trim();
  if (url) {
    try {
      if (new URL(url).protocol !== "https:") return { error: "googleReviewUrl: https-osoite vaaditaan" };
    } catch {
      return { error: "googleReviewUrl: virheellinen osoite" };
    }
  }
  const kk = Number(b.kontrollikutsuKk);
  if (!Number.isInteger(kk) || kk < 1 || kk > 60) return { error: "kontrollikutsuKk: 1–60" };
  return {
    googleReviewUrl: url || null,
    arvosteluAjoitus: b.arvosteluAjoitus === "next_day" ? "next_day" : "same_day",
    kontrollikutsuKk: kk,
  };
}

export async function saveCareSettings(
  klinikId: string | null,
  input: CareSettings,
): Promise<{ ok: boolean; backend: "db" | "mock" }> {
  if (!klinikId || !(await isDbAvailable())) {
    Object.assign(MEM_CARE, input);
    return { ok: true, backend: "mock" };
  }
  return withDb<{ ok: boolean; backend: "db" | "mock" }>(
    async (db) => {
      await db.klinik.update({ where: { id: klinikId }, data: input });
      return { ok: true, backend: "db" };
    },
    { ok: false, backend: "db" },
    "saveCareSettings",
  );
}
