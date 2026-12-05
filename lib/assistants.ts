/**
 * GÖREV A — "AI-avustajat": työnkulut (lib/workflows/definitions.ts
 * WORKFLOW_DEFS) ryhmiteltynä avustajiksi. Jokainen `workflowIds`-viittaus
 * osoittaa OLEMASSA olevaan, ajettavaan työnkulkuun (lib/workflows/runner.ts).
 *
 * Tunnusluvut ovat mock-dataa (kuukausi). Kun päällekkäistä dataa on jo
 * olemassa (työnkulkujen ajokerrat), se luetaan sieltä. Uusilla avustajilla
 * (noStats) ei ole vielä tilastoja — niille ei keksitä lukuja.
 */
import { workflows } from "@/lib/mock/data";
import { calculateQualityScore } from "@/lib/quality-score";

export type AssistantId =
  | "vastaanotto"
  | "pikavastaus"
  | "seuranta"
  | "heratys"
  | "ajanhallinta"
  | "esivalmistelu"
  | "jalkihoito"
  | "arvostelut"
  | "kontrollikutsu";

export type AssistantDef = {
  id: AssistantId;
  /** Taustalla olevat työnkulut (lib/mock/data.ts `workflows` id:t). */
  workflowIds: string[];
  /** Vastaanotto on itse agentti, ei ajastettu automaatio — aina päällä. */
  alwaysOn?: boolean;
  /** Kuukauden keskustelut / kontaktoidut henkilöt. */
  conversations: number;
  /** Kuukauden ajanvaraukset, jotka avustaja sai aikaan. */
  appointments: number;
  /** Keskimääräinen vastausaika (s) — laatupisteiden syöte. */
  avgResponseSec: number;
  /** Avustajakohtainen lisätieto (Assistants.<id>Highlight, ICU-parametrit). */
  highlight: Record<string, number>;
  /** Uusi avustaja: ei vielä tilastoja → mittarit ja laatupisteet piilotetaan. */
  noStats?: boolean;
};

const runs = (id: string) => workflows.find((w) => w.id === id)?.ajokerrat ?? 0;

export const ASSISTANTS: AssistantDef[] = [
  {
    id: "vastaanotto",
    workflowIds: [],
    alwaysOn: true,
    conversations: 1240,
    appointments: 412,
    avgResponseSec: 4,
    highlight: { afterHours: 38 }, // % keskusteluista aukioloaikojen ulkopuolella
  },
  {
    id: "pikavastaus",
    workflowIds: ["ensikontaktisoitto"],
    conversations: 186,
    appointments: 71,
    avgResponseSec: 42,
    highlight: { medianSec: 38 },
  },
  {
    id: "seuranta",
    workflowIds: ["kuuma-seuranta"],
    conversations: runs("kuuma-seuranta"),
    appointments: 58,
    avgResponseSec: 90,
    highlight: { touches: 1026, perLead: 3 },
  },
  {
    id: "heratys",
    workflowIds: ["reaktivointi"],
    conversations: 480,
    appointments: 38,
    avgResponseSec: 300,
    highlight: { segments: 4 },
  },
  {
    id: "ajanhallinta",
    // Peruuntuneen ajan täyttö jonosta tapahtuu peruutuksen yhteydessä (lib/waitlist.ts),
    // ei erillisenä ajastettuna työnkulkuna.
    workflowIds: ["ajanvaraus-muistutus"],
    conversations: runs("ajanvaraus-muistutus"),
    appointments: 764,
    avgResponseSec: 120,
    highlight: { refilled: 23 },
  },
  // Görev 2 — hoitopolun avustajat. Entinen "Palaute"-avustaja (viittasi olemattomaan
  // tyytyvaisyyskysely-työnkulkuun) korvattiin Arvostelut-avustajalla.
  { id: "esivalmistelu", workflowIds: ["esivalmistelu"], conversations: 0, appointments: 0, avgResponseSec: 0, highlight: {}, noStats: true },
  { id: "jalkihoito", workflowIds: ["jalkihoito"], conversations: 0, appointments: 0, avgResponseSec: 0, highlight: {}, noStats: true },
  { id: "arvostelut", workflowIds: ["arvostelut"], conversations: 0, appointments: 0, avgResponseSec: 0, highlight: {}, noStats: true },
  { id: "kontrollikutsu", workflowIds: ["kontrollikutsu"], conversations: 0, appointments: 0, avgResponseSec: 0, highlight: {}, noStats: true },
];

export type AssistantWithStats = AssistantDef & {
  conversionRate: number; // %, 1 desimaali
  qualityScore: number; // 0–100
};

export function conversionRate(a: Pick<AssistantDef, "conversations" | "appointments">): number {
  if (a.conversations <= 0) return 0;
  return Math.round((a.appointments / a.conversations) * 1000) / 10;
}

export function listAssistants(): AssistantWithStats[] {
  return ASSISTANTS.map((a) => {
    const rate = conversionRate(a);
    return {
      ...a,
      conversionRate: rate,
      qualityScore: calculateQualityScore({ conversionRate: rate, avgResponseSec: a.avgResponseSec }),
    };
  });
}
