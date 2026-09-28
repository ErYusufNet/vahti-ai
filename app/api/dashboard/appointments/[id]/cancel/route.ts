import { NextResponse } from "next/server";
import { auth } from "@/auth";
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
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
  if (!(await isDbAvailable())) {
    return NextResponse.json({ backend: "mock" });
  }

  const { id } = await params;
  const result = await cancelAndFillFromWaitlist(id);
  if (!result) {
    return NextResponse.json(
      { error: "Aikaa ei löytynyt tai se on jo peruttu" },
      { status: 404 },
    );
  }
  return NextResponse.json({ backend: "db", ...result });
}
