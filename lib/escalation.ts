/**
 * Henkilökunnalle ilmoittaminen (eskalaatio). Käyttää yhteydenottopyyntöjä
 * (lib/callbacks.ts), jotka näkyvät heti dashboardin Yhteydenottopyynnöt-
 * sivulla ja jaetaan round-robinilla tiimin jäsenelle. Toimii myös ilman
 * tietokantaa (muistivarasto).
 *
 * Syyt:
 *  - human_request : potilas pyysi ihmistä
 *  - emergency     : hätätilanne (potilaalle on kerrottu 112)
 *  - complication  : jälkihoitovastauksessa komplikaatio-oire (jalkihoito)
 *  - not_ready     : potilas ei ole valmis toimenpiteeseen (esivalmistelu)
 *  - negative_feedback : kielteinen vastaus tyytyväisyyskysymykseen (arvostelut)
 */
import { createCallbackRequest } from "@/lib/callbacks";

export type EscalationReason =
  | "human_request"
  | "emergency"
  | "complication"
  | "not_ready"
  | "negative_feedback";

const SUBJECT: Record<EscalationReason, string> = {
  human_request: "Potilas pyysi ihmistä",
  emergency: "HÄTÄ — potilaalle kerrottu 112",
  complication: "Jälkihoito: mahdollinen komplikaatio",
  not_ready: "Esivalmistelu: potilas ei ole valmis",
  negative_feedback: "Kielteinen palaute",
};

export async function notifyStaff(input: {
  reason: EscalationReason;
  summary: string;
  name?: string | null;
  phone?: string | null;
  klinikId?: string;
  source?: "agent" | "workflow";
}): Promise<{ ok: boolean; id: string; backend: "db" | "mock" }> {
  const res = await createCallbackRequest({
    nimi: input.name?.trim() || "Tuntematon potilas",
    puhelin: input.phone ?? undefined,
    aihe: SUBJECT[input.reason],
    viesti: input.summary.slice(0, 2000),
    tapa: "teksti",
    lahde: input.source ?? "agent",
    klinikId: input.klinikId,
  });
  if (input.reason === "emergency" || input.reason === "complication") {
    console.warn(`[escalation] ${SUBJECT[input.reason]}: ${input.summary.slice(0, 200)}`);
  }
  return { ok: res.ok, id: res.id, backend: res.backend };
}
