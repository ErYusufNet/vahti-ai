/**
 * Görev 9 — puhelun orkestrointi (ei-striimaava):
 *   nauhoitus → Soniox STT → Claude-agentti → Soniox TTS → Twilio <Play>
 *
 * Striimauksen (matala viive) voi lisätä myöhemmin Twilio Media Streams +
 * Sonioxin reaaliaikaisella WebSocket-yhteydellä (lib/voice/soniox-stt.ts
 * tukee jo async-striimin syöttöä); tämä on toimeksiannon mukainen
 * "aloita yksinkertaisesta" -versio (kokonainen nauhoitus kerrallaan).
 */
import { runAgent, type ChatMsg } from "@/lib/agent/claude";
import { appendConversationTurn } from "@/lib/conversations";
import { appendSession, getSession } from "./store";
import { integrationStatus } from "@/lib/env";
import { inboundGuard } from "@/lib/agent/guard";
import { takeoverReply } from "@/lib/agent/safety";

export function voiceIntegrationSummary() {
  const s = integrationStatus();
  return {
    twilio: s.twilio,
    soniox: s.soniox,
    anthropic: s.anthropic,
    // Säilytetty vertailua varten — eivät enää käytössä puhelinvirrassa.
    deepgram: s.deepgram,
    elevenlabs: s.elevenlabs,
  };
}

/**
 * Yksi puhelun vuoro: litteroitu teksti → agentin vastausteksti.
 * Säilyttää keskusteluhistorian CallSid:n mukaan.
 */
export async function handleVoiceTurn(
  callSid: string,
  transcript: string,
  fromNumber: string,
): Promise<{ reply: string; language: "fi" | "en"; mode: string; hangup?: boolean }> {
  // Poistumissana → optOut + vahvistus ja puhelu päättyy. Henkilökunnan hoitama
  // keskustelu → tekoäly ei vastaa, potilaalle kerrotaan, että henkilökunta hoitaa asian.
  const guard = await inboundGuard({ text: transcript, contact: fromNumber, channel: "voice" });
  if (guard) {
    const reply = guard.kind === "opt_out" ? guard.reply : takeoverReply(guard.language);
    await appendConversationTurn({
      channel: "voice",
      contact: fromNumber,
      lang: guard.language,
      userText: transcript,
      aiText: guard.kind === "opt_out" ? reply : null,
    });
    return { reply, language: guard.language, mode: guard.kind, hangup: true };
  }

  appendSession(callSid, "user", transcript);
  const history: ChatMsg[] = getSession(callSid).messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  // fromNumber = Twilion ilmoittama soittajan numero → vahvistettu (ks. ToolContext).
  const result = await runAgent(history, { verifiedPhone: fromNumber });
  appendSession(callSid, "assistant", result.reply);

  // Talteen tietokantaan (no-op ilman DB:tä)
  await appendConversationTurn({
    channel: "voice",
    contact: fromNumber,
    lang: result.language,
    userText: transcript,
    aiText: result.reply,
  });

  return { reply: result.reply, language: result.language, mode: result.mode };
}
