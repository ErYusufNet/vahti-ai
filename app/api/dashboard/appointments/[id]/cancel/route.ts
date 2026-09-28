import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";
import { isDbAvailable } from "@/lib/db";
import { cancelAndFillFromWaitlist } from "@/lib/waitlist";

/**
 * GÖREV D — POST /api/dashboard/appointments/:id/cancel
 * Peruu ajan ja täyttää sen jonotuslistalta (Ajanhallinta-avustaja).
 * Ilman tietokantaa palauttaa { backend: "mock" } — tällöin kalenterinäkymä
 * simuloi saman lopputuloksen selaimessa.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { ctx, error } = await requireUser();
  if (error) return error;
  if (!(await isDbAvailable())) {
    return NextResponse.json({ backend: "mock" });
  }

  const { id } = await params;
  const result = await cancelAndFillFromWaitlist(id, ctx.klinikId!);
  if (!result) {
    return NextResponse.json(
      { error: "Aikaa ei löytynyt tai se on jo peruttu" },
      { status: 404 },
    );
  }
  await writeAudit({
    action: "appointment.cancel",
    entity: "appointment",
    entityId: id,
    klinikId: ctx.klinikId,
    userId: ctx.userId,
    userEmail: ctx.email,
    detail: result,
  });
  return NextResponse.json({ backend: "db", ...result });
}
