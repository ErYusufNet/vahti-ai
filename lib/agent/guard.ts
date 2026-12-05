/**
 * Saapuvan viestin esikäsittely ennen agenttia — yhteinen /api/chatille,
 * WhatsApp-webhookille ja Twilio-puhelulle:
 *  1) poistumissana (STOP / PYSÄYTÄ / EI KIITOS / peruuta tilaus …)
 *     → liidi optOut=true + vahvistusviesti, agenttia ei ajeta;
 *  2) keskustelu henkilökunnan hoidossa (humanTakeover) → tekoäly ei vastaa.
 * Palauttaa null, kun agentti saa vastata normaalisti.
 */
import {
  isOptOutMessage,
  markConversationOptOut,
  markOptOut,
  optOutConfirmation,
} from "@/lib/compliance";
import { isContactTakenOver, isConversationTakenOver } from "@/lib/takeover";
import { detectLanguage } from "./claude";

export type GuardResult =
  | { kind: "opt_out"; reply: string; language: "fi" | "en" }
  | { kind: "takeover"; language: "fi" | "en" };

export async function inboundGuard(opts: {
  text: string;
  /** Kanavan vahvistama numero (WhatsApp/puhelu) — opt-out ja devralma haetaan tällä. */
  contact?: string | null;
  channel?: string;
  conversationId?: string;
}): Promise<GuardResult | null> {
  const language = detectLanguage(opts.text);
  if (isOptOutMessage(opts.text)) {
    if (opts.contact) await markOptOut(opts.contact);
    else if (opts.conversationId) await markConversationOptOut(opts.conversationId);
    return { kind: "opt_out", reply: optOutConfirmation(language), language };
  }
  const takenOver = opts.conversationId
    ? await isConversationTakenOver(opts.conversationId)
    : opts.contact && opts.channel
      ? await isContactTakenOver(opts.contact, opts.channel)
      : false;
  if (takenOver) return { kind: "takeover", language };
  return null;
}
