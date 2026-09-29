import { NextResponse } from "next/server";
import { getSuperadmin, withAdminAccess } from "@/lib/admin-access";
import { listRecentActivity } from "@/lib/activity";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/admin/clinics/:id/activity?reason=tukipyyntö%20%23123
 * Yhden klinikan viimeisimmät tapahtumat (sisältää potilasnimiä) tukea /
 * vianselvitystä varten. Vain superadmin; pääsy kirjataan AdminAccessLogiin
 * ENNEN kuin data haetaan.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Tuntematon klinikka → 404 kirjaamatta (ei dataa, ei pääsyä). Roolitarkistus ensin,
  // jottei klinikka-id:iden olemassaoloa voi urkkia ilman superadmin-roolia.
  if (!(await getSuperadmin())) return NextResponse.json({ error: "not-found" }, { status: 404 });
  const klinik = await prisma.klinik.findUnique({ where: { id }, select: { id: true } });
  if (!klinik) return NextResponse.json({ error: "clinic-not-found" }, { status: 404 });

  const limit = Math.min(Number(new URL(req.url).searchParams.get("limit")) || 20, 50);
  return withAdminAccess(req, { klinikId: id, action: "clinic.activity.view", detail: { limit } }, async () =>
    listRecentActivity({ klinikId: id, limit }),
  );
}
