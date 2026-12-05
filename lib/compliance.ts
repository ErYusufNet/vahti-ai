/**
 * Uyum (compliance) — markkinointikielto (opt-out), markkinointilupa ja
 * viestien poistumisohje.
 *
 *  - Kun potilas vastaa "STOP", "PYSÄYTÄ", "EI KIITOS", "peruuta tilaus" tms.,
 *    liidi merkitään optOut=true ja hänelle lähetetään vahvistus. Sen jälkeen
 *    hänelle EI lähetetä mitään automaattista viestiä eikä soiteta
 *    (lib/workflows/runner.ts, lib/waitlist.ts).
 *  - Kampanjaluonteiset työnkulut (MARKETING_WORKFLOWS) vaativat lisäksi
 *    marketingConsent=true. Muistutukset ja vastaukset potilaan omiin
 *    kysymyksiin ovat tiedottamista eivätkä vaadi lupaa.
 *  - Jokaisen markkinointiviestin loppuun lisätään poistumisohje
 *    (optOutFooter, käytetään messageFor-pohjissa).
 *
 * Ilman tietokantaa merkinnät pidetään muistissa (demo), kuten muuallakin.
 */
import { withDb } from "@/lib/db";
import { phoneKey } from "@/lib/phone";

export type Lang = "fi" | "en";

/** Työnkulut, jotka ovat markkinointia → vaativat marketingConsent=true ja poistumisohjeen. */
export const MARKETING_WORKFLOWS = new Set(["reaktivointi", "arvostelut", "kontrollikutsu"]);

export function isMarketingWorkflow(id: string): boolean {
  return MARKETING_WORKFLOWS.has(id);
}

/**
 * Poistumissanat. Verrataan KOKO viestiin (välimerkit ja ylimääräiset välit pois),
 * jotta esim. "ei kiitos, se riittää" tai "peruuta aikani" ei vahingossa
 * merkitse potilasta kieltäytyneeksi.
 */
const OPT_OUT_PHRASES = [
  "stop",
  "stopp",
  "pysäytä",
  "pysayta",
  "lopeta",
  "ei kiitos",
  "peruuta tilaus",
  "peru tilaus",
  "unsubscribe",
  "opt out",
  "optout",
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:"'()\-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isOptOutMessage(text: string): boolean {
  return OPT_OUT_PHRASES.includes(normalize(text));
}

export function optOutConfirmation(lang: Lang): string {
  return lang === "en"
    ? "You have been unsubscribed. We will no longer send you automatic messages or call you. You can still contact the clinic at any time."
    : "Sinut on poistettu viestilistalta. Emme enää lähetä sinulle automaattisia viestejä emmekä soita. Voit silti ottaa yhteyttä klinikkaan milloin tahansa.";
}

/** Poistumisohje jokaisen markkinointiviestin loppuun. */
export function optOutFooter(lang: Lang): string {
  return lang === "en"
    ? "Reply STOP to stop receiving these messages."
    : "Vastaa STOP, jos et halua enää näitä viestejä.";
}

// --- Mock-tila (ei tietokantaa) ------------------------------------------
const MEM_OPTED_OUT = new Set<string>();

/**
 * Merkitsee yhteystiedon (puhelinnumero) kieltäytyneeksi: kaikki saman numeron
 * liidit → optOut=true, optOutAt=nyt, marketingConsent=false.
 * Palauttaa päivitettyjen liidien määrän (mock-tilassa 0).
 */
export async function markOptOut(contact: string): Promise<{ updated: number; backend: "db" | "mock" }> {
  const key = phoneKey(contact);
  if (key.length < 6) return { updated: 0, backend: "mock" };
  const res = await withDb<{ updated: number; backend: "db" | "mock" } | null>(
    async (db) => {
      const ids = await leadIdsForPhone(db, key);
      if (ids.length === 0) return { updated: 0, backend: "db" as const };
      const r = await db.lead.updateMany({
        where: { id: { in: ids } },
        data: { optOut: true, optOutAt: new Date(), marketingConsent: false },
      });
      return { updated: r.count, backend: "db" as const };
    },
    null,
    "markOptOut",
  );
  if (res) return res;
  MEM_OPTED_OUT.add(key);
  return { updated: 0, backend: "mock" };
}

/** Web-chatissa ei ole vahvistettua numeroa: merkitään tallennetun keskustelun liidi. */
export async function markConversationOptOut(conversationId: string): Promise<boolean> {
  return withDb(
    async (db) => {
      const conv = await db.konusma.findUnique({ where: { id: conversationId }, select: { leadId: true } });
      if (!conv) return false;
      await db.lead.update({
        where: { id: conv.leadId },
        data: { optOut: true, optOutAt: new Date(), marketingConsent: false },
      });
      return true;
    },
    false,
    "markConversationOptOut",
  );
}

type Db = Parameters<Parameters<typeof withDb>[0]>[0];

/** Liidit, joiden numero on sama (eri kirjoitusasut huomioiden). */
async function leadIdsForPhone(db: Db, key: string): Promise<string[]> {
  // Esisuodatus neljällä viimeisellä numerolla, tarkka vertailu phoneKey-avaimella.
  const rows = await db.lead.findMany({
    where: { puhelin: { contains: key.slice(-4) } },
    select: { id: true, puhelin: true },
    take: 500,
  });
  return rows.filter((r) => phoneKey(r.puhelin) === key).map((r) => r.id);
}

/**
 * Kaikkien kieltäytyneiden liidien puhelinavaimet (phoneKey). Työnkulut ja
 * jonotuslista tarkistavat jokaisen vastaanottajan tätä joukkoa vasten — myös
 * ne ajanvaraukset/jonottajat, joita ei ole linkitetty liidiin.
 */
export async function optedOutPhoneKeys(klinikId?: string): Promise<Set<string>> {
  const rows = await withDb(
    (db) =>
      db.lead.findMany({
        where: { optOut: true, puhelin: { not: null }, ...(klinikId ? { klinikId } : {}) },
        select: { puhelin: true },
      }),
    [] as { puhelin: string | null }[],
    "optedOutPhoneKeys",
  );
  const set = new Set(MEM_OPTED_OUT);
  for (const r of rows) {
    const k = phoneKey(r.puhelin);
    if (k.length >= 6) set.add(k);
  }
  return set;
}

export function isContactOptedOut(contact: string | null | undefined, optedOut: Set<string>): boolean {
  const k = phoneKey(contact);
  return k.length >= 6 && optedOut.has(k);
}
