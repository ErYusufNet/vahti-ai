/**
 * GÖREV A — "AI-avustajat": aiemmat työnkulut (lib/mock/data.ts `workflows`)
 * uudelleenbrändättynä kuudeksi avustajaksi. Työnkulkuja EI poistettu —
 * jokainen avustaja viittaa `workflowIds`-kentällä olemassa oleviin
 * automaatioihin, joita voi edelleen ajaa (lib/workflows/runner.ts).
 *
 * Tunnusluvut ovat mock-dataa (kuukausi). Kun päällekkäistä dataa on jo
 * olemassa (työnkulkujen ajokerrat), se luetaan sieltä.
 */
import { workflows } from "@/lib/mock/data";
import { calculateQualityScore } from "@/lib/quality-score";

export type AssistantId =
  | "vastaanotto"
  | "pikavastaus"
  | "seuranta"
  | "heratys"
  | "ajanhallinta"
  | "palaute";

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
    workflowIds: ["ajanvaraus-muistutus", "peruuntuneen-seuranta"],
    conversations: runs("ajanvaraus-muistutus"),
    appointments: 764,
    avgResponseSec: 120,
    highlight: { refilled: 23 },
  },
  {
    id: "palaute",
    workflowIds: ["tyytyvaisyyskysely"],
    conversations: 318,
    appointments: 64,
    avgResponseSec: 60,
    highlight: { nps: 64, escalated: 5 },
  },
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
