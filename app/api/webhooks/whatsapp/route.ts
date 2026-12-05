import { NextResponse } from "next/server";
import { runAgent, detectLanguage } from "@/lib/agent/claude";
import { handleWorkflowReply } from "@/lib/workflows/replies";
import { appendConversationTurn } from "@/lib/conversations";
import {
  parseInboundMessage,
  sendWhatsAppText,
  verifyWhatsAppSignature,
  isWhatsAppConfigured,
} from "@/lib/integrations/whatsapp";
import { env } from "@/lib/env";
import { logUsage } from "@/lib/usage";
import { inboundGuard } from "@/lib/agent/guard";

/**
 * Görev 5 — WhatsApp Business Cloud API -webhook.
 *
 * GET  : Metan webhook-vahvistus (hub.verify_token === WHATSAPP_VERIFY_TOKEN)
 * POST : saapuva viesti → Claude-agentti → vastaus takaisin WhatsAppiin →
 *        keskustelu talteen tietokantaan.
 *
 * "Anahtar yok" -modu:
 *  - GET vahvistus toimii heti kun WHATSAPP_VERIFY_TOKEN on asetettu.
 *  - POST ajaa agentin (mock-vastaus jos ei ANTHROPIC_API_KEY:tä), mutta
 *    vastausta ei lähetetä WhatsAppiin ilman WHATSAPP_TOKEN/PHONE_ID:tä —
 *    se vain kirjataan. Vastauksen JSON kertoo `delivery`-tilan.
 */

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = env.whatsappVerifyToken();

  if (!expected) {
    return NextResponse.json(
      { error: "WHATSAPP_VERIFY_TOKEN ei ole asetettu .env-tiedostossa" },
      { status: 503 },
    );
  }
  if (mode === "subscribe" && token === expected) {
    return new NextResponse(challenge ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWhatsAppSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true, skipped: "ei JSON" });
  }

  const inbound = parseInboundMessage(body);
  // Meta odottaa aina 200:aa (muuten uudelleenyritys) — myös statuspäivityksille.
  if (!inbound) {
    return NextResponse.json({ ok: true, skipped: "ei tekstiviestiä" });
  }

  // 0) Poistumissana → optOut + vahvistus. Henkilökunnan hoitama keskustelu → ei
  //    tekoälyvastausta, potilaan viesti tallennetaan henkilökunnalle.
  const guard = await inboundGuard({ text: inbound.text, contact: inbound.from, channel: "whatsapp" });
  if (guard) {
    let guardDelivery = "none";
    if (guard.kind === "opt_out") {
      try {
        guardDelivery = (await sendWhatsAppText(inbound.from, guard.reply)).mode;
      } catch (err) {
        guardDelivery = "error";
        console.error("[whatsapp] opt-out-vahvistus epäonnistui:", err);
      }
    }
    await appendConversationTurn({
      channel: "whatsapp",
      contact: inbound.from,
      name: inbound.name,
      lang: guard.language,
      userText: inbound.text,
      aiText: guard.kind === "opt_out" ? guard.reply : null,
    });
    await logUsage("whatsapp", 1);
    return NextResponse.json({ ok: true, handled: guard.kind, delivery: guardDelivery });
  }

  // 0b) Vastaus avustajan kysymykseen (valmius / jälkihoito-oire / tyytyväisyys).
  const wfReply = await handleWorkflowReply({
    contact: inbound.from,
    text: inbound.text,
    language: detectLanguage(inbound.text),
    name: inbound.name,
  });
  if (wfReply) {
    let wfDelivery = "error";
    try {
      wfDelivery = (await sendWhatsAppText(inbound.from, wfReply.reply)).mode;
    } catch (err) {
      console.error("[whatsapp] avustajavastaus epäonnistui:", err);
    }
    await appendConversationTurn({
      channel: "whatsapp",
      contact: inbound.from,
      name: inbound.name,
      lang: detectLanguage(inbound.text),
      userText: inbound.text,
      aiText: wfReply.reply,
    });
    await logUsage("whatsapp", 1);
    return NextResponse.json({ ok: true, handled: wfReply.handled, delivery: wfDelivery });
  }

  // 1) Agentti
  // inbound.from = Metan vahvistama lähettäjän numero → vahvistettu (ks. ToolContext).
  const result = await runAgent([{ role: "user", content: inbound.text }], { verifiedPhone: inbound.from });

  // 2) Vastaus takaisin WhatsAppiin (tai loki jos avain puuttuu)
  let delivery: { mode: string; id?: string; error?: string };
  try {
    delivery = await sendWhatsAppText(inbound.from, result.reply);
  } catch (err) {
    delivery = { mode: "error", error: String(err) };
  }

  // 3) Talteen tietokantaan (no-op ilman DB:tä)
  const stored = await appendConversationTurn({
    channel: "whatsapp",
    contact: inbound.from,
    name: inbound.name,
    lang: result.language,
    userText: inbound.text,
    aiText: result.reply,
  });

  // GÖREV C — käyttöseuranta: yksi vaihdettu WhatsApp-viesti.
  await logUsage("whatsapp", 1);

  return NextResponse.json({
    ok: true,
    agent: result.mode, // "live" | "mock"
    delivery: delivery.mode, // "live" | "mock" | "error"
    persisted: stored.saved,
    whatsappConfigured: isWhatsAppConfigured(),
    reply: result.reply,
  });
}
