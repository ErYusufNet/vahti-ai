import type { ChatMsg } from "./claude";

/**
 * /api/chat ja /api/chat/stream -pyynnön runko:
 *   { "message": "..." }   tai   { "messages": [{ role, content }, ...] }
 */
export function parseChatBody(body: unknown): { messages: ChatMsg[] } | { error: string } {
  const b = (body ?? {}) as { message?: unknown; messages?: unknown };

  if (typeof b.message === "string" && b.message.trim()) {
    return { messages: [{ role: "user", content: b.message.trim() }] };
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
    return { messages };
  }
  return { error: "Kenttä 'message' tai 'messages' vaaditaan" };
}
