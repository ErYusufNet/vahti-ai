import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { withDb } from "@/lib/db";

/** GÖREV C — POST /api/settings/backup : tallentaa klinikan PSTN-varanumeron. */
export async function POST(req: Request) {
  // Klinikan asetus → vain admin, ja vain OMA klinikka.
  const { ctx, error } = await requireUser({ role: "admin" });
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { number?: unknown };
  const num = String(body.number ?? "").trim() || null;

  const res = await withDb<{ ok: boolean; backend: "db" | "mock" }>(
    async (db) => {
      if (!ctx.klinikId) return { ok: false, backend: "db" };
      await db.klinik.update({
        where: { id: ctx.klinikId },
        data: { varayhteysNumero: num },
      });
      return { ok: true, backend: "db" };
    },
    { ok: false, backend: "mock" },
    "saveBackupNumber",
  );

  return NextResponse.json(res);
}
