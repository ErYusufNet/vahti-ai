import { withAdminAccess } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/admin/clinics — kaikki klinikat (vain superadmin, pääsy kirjataan).
 * Palauttaa perustiedot ja rivimäärät, EI potilastietoja.
 */
export async function GET(req: Request) {
  return withAdminAccess(req, { klinikId: null, action: "clinics.list" }, async () => {
    const rows = await prisma.klinik.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        ad: true,
        plan: true,
        createdAt: true,
        _count: { select: { kullanicilar: true, leadler: true, ajanvaraukset: true } },
      },
    });
    return { rows };
  });
}
