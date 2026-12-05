/**
 * Agentin turvasäännöt sääntöpohjaiselle (mock) tilalle ja webhookeille.
 * Live-tilassa samat säännöt ovat system promptissa (lib/agent/knowledge.ts)
 * ja Claude kutsuu notify_staff-työkalua; mock-tilassa ne tunnistetaan näillä
 * avainsanoilla, jotta käytös on sama myös ilman ANTHROPIC_API_KEY:tä.
 */
import { clinic } from "@/lib/mock/data";

export type Lang = "fi" | "en";

const EMERGENCY =
  /(hengitysvaike|en saa henke|ei saa henke|tukehtu|runsas verenvuoto|verenvuoto ei lopu|vuotaa paljon|tajuton|pyörtyi|rintakipu|turvotus leviää|turvotus kaula|turvonnut silmä|hätä|can'?t breathe|difficulty breathing|heavy bleeding|bleeding won'?t stop|unconscious|fainted|chest pain|swelling (in|of) (my )?(neck|throat|eye)|emergency)/i;

const HUMAN =
  /(ihmisen kanssa|oikean ihmisen|haluan puhua (henkilö|ihmi|jonkun)|henkilökunna|vastaanottovirkailija|ihminen kiitos|real person|human|speak to (someone|a person|staff)|talk to (someone|a person|staff)|receptionist)/i;

export function isEmergencyText(text: string): boolean {
  return EMERGENCY.test(text);
}

export function isHumanRequestText(text: string): boolean {
  return HUMAN.test(text);
}

/** Esittäytyminen keskustelun ensimmäisessä vastauksessa. */
export function aiIntro(lang: Lang): string {
  return lang === "en"
    ? `Hi, I'm ${clinic.ad}'s AI assistant.`
    : `Hei, olen ${clinic.ad} -klinikan tekoälyavustaja.`;
}

export function emergencyReply(lang: Lang): string {
  return lang === "en"
    ? "This may be an emergency — please call the emergency number 112 right away. I have also notified our staff."
    : "Tämä voi olla hätätilanne — soita heti hätänumeroon 112. Olen myös ilmoittanut asiasta henkilökunnallemme.";
}

export function humanHandoffReply(lang: Lang): string {
  return lang === "en"
    ? "Of course. I have passed your request to our staff and they will contact you as soon as possible."
    : "Totta kai. Välitin pyyntösi henkilökunnallemme, ja he ottavat sinuun yhteyttä mahdollisimman pian.";
}

/** Vastaus, kun keskustelu on henkilökunnan hoidossa eikä tekoäly vastaa. */
export function takeoverReply(lang: Lang): string {
  return lang === "en"
    ? "Our staff is handling this conversation and will reply to you shortly."
    : "Henkilökuntamme hoitaa tätä keskustelua ja vastaa sinulle pian.";
}
