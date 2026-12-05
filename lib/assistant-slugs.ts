import type { AssistantId } from "@/lib/assistants";

/** Markkinointisivujen avustajat (/assistants/[slug]) — sama id kuin dashboardissa (lib/assistants.ts). */
export const ASSISTANT_SLUGS: AssistantId[] = [
  "vastaanotto",
  "pikavastaus",
  "seuranta",
  "heratys",
  "ajanhallinta",
  "esivalmistelu",
  "jalkihoito",
  "arvostelut",
  "kontrollikutsu",
];

export function isAssistantSlug(s: string): s is AssistantId {
  return (ASSISTANT_SLUGS as string[]).includes(s);
}
