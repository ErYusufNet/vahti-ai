import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";
import { setConversationTakeover } from "@/lib/takeover";

/**
 * POST /api/dashboard/conversations/:id/takeover   body: { "takeover": true | false }
 * "Ota hoitoon" (true) / "Palauta tekoälylle" (false). Kun keskustelu on
 * henkilökunnan hoidossa, tekoäly ei vastaa siinä (/api/chat, WhatsApp, Twilio).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, error } = await requireUser();
  if (error) return error;
  const { id } = await params;

  let body: { takeover?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Virheellinen JSON" }, { status: 400 });
  }
  if (typeof body.takeover !== "boolean") {
    return NextResponse.json({ error: "Kenttä 'takeover' (boolean) vaaditaan" }, { status: 400 });
  }

  const res = await setConversationTakeover(id, body.takeover, ctx.klinikId ?? null);
  if (!res.ok) {
    return NextResponse.json({ error: "Keskustelua ei löytynyt" }, { status: 404 });
  }
  await writeAudit({
    action: "conversation.takeover",
    entity: "conversation",
    entityId: id,
    klinikId: ctx.klinikId,
    userId: ctx.userId,
    userEmail: ctx.email,
    detail: { takeover: body.takeover },
  });
  return NextResponse.json({ ok: true, humanTakeover: body.takeover, backend: res.backend });
}
