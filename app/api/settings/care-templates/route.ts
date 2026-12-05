import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { createCareTemplate, listCareTemplates, parseCareTemplateInput } from "@/lib/care-templates";

/**
 * GET  /api/settings/care-templates — klinikan hoito-ohjeet (esivalmistelu / jälkihoito)
 * POST /api/settings/care-templates — uusi ohje { tyyppi, palvelu, ohje, paivat[] }.
 *      Uusi ohje on aina HYVÄKSYMÄTÖN; avustajat käyttävät sitä vasta hyväksynnän jälkeen.
 */
export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  return NextResponse.json(await listCareTemplates());
}

export async function POST(req: Request) {
  const { ctx, error } = await requireUser({ role: "admin" });
  if (error) return error;
  const parsed = parseCareTemplateInput(await req.json().catch(() => ({})));
  if ("error" in parsed) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  const res = await createCareTemplate(ctx.klinikId ?? null, parsed);
  return NextResponse.json(res, { status: res.ok ? 201 : 500 });
}
