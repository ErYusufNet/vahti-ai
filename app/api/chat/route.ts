import { NextResponse } from "next/server";
import { runAgent } from "@/lib/agent/claude";
import { parseChatBody } from "@/lib/agent/chat-body";
import { logUsage } from "@/lib/usage";
import { inboundGuard } from "@/lib/agent/guard";
import { takeoverReply } from "@/lib/agent/safety";

/**
 * Görev 2 — POST /api/chat
 *
 * Body:  { "message": "..." }   tai   { "messages": [{ role, content }, ...] }
 * Vastaa Claudella (Sonnet 5) + mock-työkalu "randevu_olustur".
 * Ilman ANTHROPIC_API_KEY:tä toimii mock-tilassa (mode: "mock").
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Virheellinen JSON" }, { status: 400 });
  }

  const parsed = parseChatBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { messages, conversationId } = parsed;

  // Poistumissana tai henkilökunnan hoitama keskustelu → tekoäly ei vastaa.
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const guard = await inboundGuard({ text: lastUser, conversationId });
  if (guard) {
    return NextResponse.json({
      reply: guard.kind === "opt_out" ? guard.reply : takeoverReply(guard.language),
      language: guard.language,
      toolCalls: [],
      mode: guard.kind === "opt_out" ? "opt_out" : "human_takeover",
      model: null,
      humanTakeover: guard.kind === "takeover",
    });
  }

  try {
    const result = await runAgent(messages);
    await logUsage("chat", 1); // GÖREV C — käyttöseuranta
    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/chat] virhe:", err);
    return NextResponse.json(
      { error: "Agentti epäonnistui", detail: String(err) },
      { status: 502 },
    );
  }
}
