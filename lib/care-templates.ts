/**
 * Klinikan hoito-ohjeet (HoitoOhje): esivalmistelu- ja jälkihoito-ohjeet, jotka
 * klinikka on itse kirjoittanut ja HYVÄKSYNYT. Esivalmistelu- ja Jälkihoito-
 * avustajat lähettävät vain hyväksyttyjä ohjeita — tekoäly ei koskaan keksi
 * hoito-ohjeita itse.
 *
 * Sama DB/mock-kaksoistila kuin muualla: ilman tietokantaa ohjeet pidetään
 * muistissa (demo-ohjeet, merkitty esimerkeiksi).
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { currentKlinikId } from "@/lib/authz";

export type CareTemplateType = "esivalmistelu" | "jalkihoito";

export type CareTemplate = {
  id: string;
  klinikId: string;
  tyyppi: CareTemplateType;
  palvelu: string;
  ohje: string;
  paivat: number[];
  hyvaksytty: boolean;
  hyvaksyttyAt: string | null;
  hyvaksyja: string | null;
  createdAt: string;
};

/** Jälkihoidon kriittiset päivät, jos ohjeessa ei ole omia. */
export const DEFAULT_AFTERCARE_DAYS = [1, 3, 7];

const MEM: CareTemplate[] = [
  {
    id: "ho_demo1",
    klinikId: "demo",
    tyyppi: "esivalmistelu",
    palvelu: "Implantti",
    ohje:
      "ESIMERKKI — klinikka muokkaa: Syö kevyesti ennen toimenpidettä. Ota säännölliset lääkkeesi tavalliseen tapaan, ellei hammaslääkäri ole toisin ohjeistanut. Ota mukaan henkilöllisyystodistus ja lista käyttämistäsi lääkkeistä.",
    paivat: [],
    hyvaksytty: true,
    hyvaksyttyAt: "2026-11-01T08:00:00Z",
    hyvaksyja: "demo@vahti.ai",
    createdAt: "2026-11-01T08:00:00Z",
  },
  {
    id: "ho_demo2",
    klinikId: "demo",
    tyyppi: "jalkihoito",
    palvelu: "Implantti",
    ohje:
      "ESIMERKKI — klinikka muokkaa: Noudata saamiasi kotihoito-ohjeita. Jos sinulla on kysyttävää tai huolestuttavia oireita, vastaa tähän viestiin, niin henkilökuntamme ottaa yhteyttä.",
    paivat: [1, 3, 7],
    hyvaksytty: true,
    hyvaksyttyAt: "2026-11-01T08:00:00Z",
    hyvaksyja: "demo@vahti.ai",
    createdAt: "2026-11-01T08:00:00Z",
  },
  {
    id: "ho_demo3",
    klinikId: "demo",
    tyyppi: "esivalmistelu",
    palvelu: "*",
    ohje: "ESIMERKKI (ei hyväksytty): Saavuthan paikalle 10 minuuttia ennen aikaasi.",
    paivat: [],
    hyvaksytty: false,
    hyvaksyttyAt: null,
    hyvaksyja: null,
    createdAt: "2026-11-02T08:00:00Z",
  },
];

type Row = {
  id: string;
  klinikId: string;
  tyyppi: string;
  palvelu: string;
  ohje: string;
  paivat: number[];
  hyvaksytty: boolean;
  hyvaksyttyAt: Date | null;
  hyvaksyja: string | null;
  createdAt: Date;
};

const toDto = (r: Row): CareTemplate => ({
  ...r,
  tyyppi: r.tyyppi === "jalkihoito" ? "jalkihoito" : "esivalmistelu",
  hyvaksyttyAt: r.hyvaksyttyAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

/**
 * Valitsee ajanvarauksen palveluun sopivan HYVÄKSYTYN ohjeen: ensin palvelun
 * nimeen osuva (kumpaan suuntaan tahansa, kirjainkoosta riippumatta), sitten
 * oletusohje "*". Hyväksymättömät ohjeet ohitetaan aina.
 */
export function pickTemplate(
  templates: CareTemplate[],
  tyyppi: CareTemplateType,
  palvelu: string,
): CareTemplate | null {
  const p = palvelu.trim().toLowerCase();
  const approved = templates.filter((t) => t.tyyppi === tyyppi && t.hyvaksytty);
  const specific = approved.find((t) => {
    const tp = t.palvelu.trim().toLowerCase();
    return tp !== "*" && tp.length > 0 && (p.includes(tp) || tp.includes(p));
  });
  return specific ?? approved.find((t) => t.palvelu.trim() === "*") ?? null;
}

/** Klinikan kaikki ohjeet (työnkulut: klinikId annetaan; dashboard: kirjautunut klinikka). */
export async function listCareTemplates(klinikId?: string): Promise<{
  templates: CareTemplate[];
  backend: "db" | "mock";
}> {
  if (await isDbAvailable()) {
    const rows = await withDb<CareTemplate[] | null>(
      async (db) => {
        const id = klinikId ?? (await currentKlinikId());
        if (!id) return null;
        const list = await db.hoitoOhje.findMany({ where: { klinikId: id }, orderBy: { createdAt: "asc" } });
        return list.map(toDto);
      },
      null,
      "listCareTemplates",
    );
    if (rows) return { templates: rows, backend: "db" };
  }
  return { templates: [...MEM], backend: "mock" };
}

/** Kaikkien klinikoiden ohjeet kerralla (cron-ajo), klinikId → ohjeet. */
export async function careTemplatesByClinic(): Promise<Map<string, CareTemplate[]>> {
  const rows = await withDb((db) => db.hoitoOhje.findMany({ where: { hyvaksytty: true } }), [] as Row[], "careTemplatesByClinic");
  const map = new Map<string, CareTemplate[]>();
  for (const r of rows) {
    const list = map.get(r.klinikId) ?? [];
    list.push(toDto(r));
    map.set(r.klinikId, list);
  }
  return map;
}

/** Mock-tilan ohjeet (simulaatio). */
export function mockCareTemplates(): CareTemplate[] {
  return [...MEM];
}

export type CareTemplateInput = {
  tyyppi: CareTemplateType;
  palvelu: string;
  ohje: string;
  paivat: number[];
};

export function parseCareTemplateInput(body: unknown): CareTemplateInput | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const tyyppi = b.tyyppi === "jalkihoito" ? "jalkihoito" : b.tyyppi === "esivalmistelu" ? "esivalmistelu" : null;
  if (!tyyppi) return { error: "tyyppi: esivalmistelu | jalkihoito" };
  const palvelu = String(b.palvelu ?? "").trim().slice(0, 120);
  const ohje = String(b.ohje ?? "").trim().slice(0, 1500);
  if (!palvelu || !ohje) return { error: "palvelu ja ohje vaaditaan" };
  const paivat = Array.isArray(b.paivat)
    ? [...new Set(b.paivat.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 60))].sort((x, y) => x - y)
    : [];
  return { tyyppi, palvelu, ohje, paivat };
}

/** Uusi ohje tallennetaan AINA hyväksymättömänä — hyväksyntä on erillinen toimi. */
export async function createCareTemplate(
  klinikId: string | null,
  input: CareTemplateInput,
): Promise<{ ok: boolean; template?: CareTemplate; backend: "db" | "mock" }> {
  if (klinikId && (await isDbAvailable())) {
    const row = await withDb(
      (db) => db.hoitoOhje.create({ data: { klinikId, ...input, hyvaksytty: false } }),
      null,
      "createCareTemplate",
    );
    return row ? { ok: true, template: toDto(row), backend: "db" } : { ok: false, backend: "db" };
  }
  const t: CareTemplate = {
    id: `ho_${Math.random().toString(36).slice(2, 10)}`,
    klinikId: "demo",
    ...input,
    hyvaksytty: false,
    hyvaksyttyAt: null,
    hyvaksyja: null,
    createdAt: new Date().toISOString(),
  };
  MEM.push(t);
  return { ok: true, template: t, backend: "mock" };
}

/** Hyväksyy tai perii hyväksynnän. Toisen klinikan ohjetta ei voi muuttaa. */
export async function setCareTemplateApproval(
  id: string,
  approved: boolean,
  klinikId: string | null,
  approverEmail: string | null,
): Promise<{ ok: boolean; backend: "db" | "mock" }> {
  const data = {
    hyvaksytty: approved,
    hyvaksyttyAt: approved ? new Date() : null,
    hyvaksyja: approved ? approverEmail : null,
  };
  const mem = MEM.find((t) => t.id === id);
  if (mem) {
    Object.assign(mem, { ...data, hyvaksyttyAt: data.hyvaksyttyAt?.toISOString() ?? null });
    return { ok: true, backend: "mock" };
  }
  if (!klinikId) return { ok: false, backend: "mock" };
  const ok = await withDb(
    async (db) => (await db.hoitoOhje.updateMany({ where: { id, klinikId }, data })).count === 1,
    false,
    "setCareTemplateApproval",
  );
  return { ok, backend: "db" };
}

export async function deleteCareTemplate(
  id: string,
  klinikId: string | null,
): Promise<{ ok: boolean; backend: "db" | "mock" }> {
  const idx = MEM.findIndex((t) => t.id === id);
  if (idx >= 0) {
    MEM.splice(idx, 1);
    return { ok: true, backend: "mock" };
  }
  if (!klinikId) return { ok: false, backend: "mock" };
  const ok = await withDb(
    async (db) => (await db.hoitoOhje.deleteMany({ where: { id, klinikId } })).count === 1,
    false,
    "deleteCareTemplate",
  );
  return { ok, backend: "db" };
}
