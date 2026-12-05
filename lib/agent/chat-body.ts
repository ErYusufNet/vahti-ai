import type { ChatMsg } from "./claude";

/**
 * /api/chat ja /api/chat/stream -pyynnön runko:
 *   { "message": "..." }   tai   { "messages": [{ role, content }, ...] }
 * Valinnainen "conversationId": tallennetun keskustelun id — jos henkilökunta on
 * ottanut sen hoitoon (humanTakeover), tekoäly ei vastaa.
 */
export type ParsedChatBody = { messages: ChatMsg[]; conversationId?: string };

export function parseChatBody(body: unknown): ParsedChatBody | { error: string } {
  const b = (body ?? {}) as { message?: unknown; messages?: unknown; conversationId?: unknown };
  const conversationId =
    typeof b.conversationId === "string" && b.conversationId.trim() ? b.conversationId.trim() : undefined;

  if (typeof b.message === "string" && b.message.trim()) {
    return { messages: [{ role: "user", content: b.message.trim() }], conversationId };
  }
  if (Array.isArray(b.messages) && b.messages.length > 0) {
    const messages = (b.messages as ChatMsg[]).filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string",
    );
    if (messages.length === 0 || messages[0].role !== "user") {
      return { error: "messages[]: ensimmäisen viestin on oltava 'user'" };
    }
    return { messages, conversationId };
  }
  return { error: "Kenttä 'message' tai 'messages' vaaditaan" };
}
