import { NextResponse } from "next/server";
import { runAgentStream } from "@/lib/agent/claude";
import { parseChatBody } from "@/lib/agent/chat-body";
import { env } from "@/lib/env";
import { logUsage } from "@/lib/usage";
import { inboundGuard } from "@/lib/agent/guard";
import { takeoverReply } from "@/lib/agent/safety";

/**
 * POST /api/chat/stream — sesli demon striimaava agentti.
 *
 * Sama runko kuin /api/chat, mutta vastaus on NDJSON-virta (rivi per tapahtuma):
 *   {"type":"start","language":"fi","mode":"live"}
 *   {"type":"text","delta":"Tarkistin kalenterin: "}
 *   {"type":"tool","name":"check_availability"}
 *   {"type":"done","reply":"…","model":"…","toolCalls":[…]}
 *   {"type":"error"}   (vain jos virta katkeaa kesken tekstin)
 *
 * Malli: ANTHROPIC_VOICE_MODEL (oletus Haiku 4.5), ei ANTHROPIC_MODEL.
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

  const lastUser = [...parsed.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const guard = await inboundGuard({ text: lastUser, conversationId: parsed.conversationId });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      if (guard) {
        // Poistumissana / henkilökunnan hoitama keskustelu: ei agenttia.
        const reply = guard.kind === "opt_out" ? guard.reply : takeoverReply(guard.language);
        const mode = guard.kind === "opt_out" ? "opt_out" : "human_takeover";
        send({ type: "start", language: guard.language, mode });
        send({ type: "text", delta: reply });
        send({ type: "done", reply, language: guard.language, mode, model: null, toolCalls: [] });
        controller.close();
        return;
      }
      try {
        const result = await runAgentStream(
          parsed.messages,
          {
            onStart: ({ language, mode }) => send({ type: "start", language, mode }),
            onText: (delta) => send({ type: "text", delta }),
            onToolStart: (name) => send({ type: "tool", name }),
          },
          env.anthropicVoiceModel(),
        );
        send({
          type: "done",
          reply: result.reply,
          language: result.language,
          mode: result.mode,
          model: result.model,
          toolCalls: result.toolCalls,
        });
        await logUsage("chat", 1); // GÖREV C — käyttöseuranta
      } catch (err) {
        console.error("[/api/chat/stream] virhe:", err);
        send({ type: "error" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-cache, no-transform",
    },
  });
}
