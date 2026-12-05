import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { deleteCareTemplate, setCareTemplateApproval } from "@/lib/care-templates";

/**
 * PATCH  /api/settings/care-templates/:id  { "approved": true | false } — hyväksyntä (admin)
 * DELETE /api/settings/care-templates/:id
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, error } = await requireUser({ role: "admin" });
  if (error) return error;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { approved?: unknown };
  if (typeof body.approved !== "boolean") {
    return NextResponse.json({ ok: false, error: "approved (boolean) vaaditaan" }, { status: 400 });
  }
  const res = await setCareTemplateApproval(id, body.approved, ctx.klinikId ?? null, ctx.email ?? null);
  return NextResponse.json(res, { status: res.ok ? 200 : 404 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, error } = await requireUser({ role: "admin" });
  if (error) return error;
  const { id } = await params;
  const res = await deleteCareTemplate(id, ctx.klinikId ?? null);
  return NextResponse.json(res, { status: res.ok ? 200 : 404 });
}
