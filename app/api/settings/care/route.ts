import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { parseCareSettings, saveCareSettings } from "@/lib/clinic-settings";

/**
 * POST /api/settings/care — hoitopolun avustajien asetukset:
 * { googleReviewUrl, arvosteluAjoitus: "same_day" | "next_day", kontrollikutsuKk }
 */
export async function POST(req: Request) {
  const { ctx, error } = await requireUser({ role: "admin" });
  if (error) return error;
  const parsed = parseCareSettings(await req.json().catch(() => ({})));
  if ("error" in parsed) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  return NextResponse.json(await saveCareSettings(ctx.klinikId ?? null, parsed));
}
