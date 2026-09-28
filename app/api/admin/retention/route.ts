import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";
import { env } from "@/lib/env";
import { isDbAvailable } from "@/lib/db";
import { runRetention } from "@/lib/retention";

/**
 * POST /api/admin/retention — tietojen säilytysajon käsikäynnistys.
 *
 *   ?dryRun=false  → suorittaa oikeasti. OLETUS on dryRun (vain lasketaan).
 *
 * Oikeudet:
 *  - klinikan admin-käyttäjä → ajo rajataan HÄNEN klinikkaansa
 *  - `Authorization: Bearer $CRON_SECRET` → kaikki klinikat (ulkoinen ajastin)
 */
export async function POST(req: Request) {
  const secret = env.cronSecret();
  const bearer = req.headers.get("authorization");
  const system = !!secret && bearer === `Bearer ${secret}`;

  let klinikId: string | undefined;
  if (!system) {
    const { ctx, error } = await requireUser({ role: "admin" });
    if (error) return error;
    klinikId = ctx.klinikId ?? undefined;
  }
  if (!(await isDbAvailable())) {
    return NextResponse.json({ ok: false, error: "Tietokanta ei ole käytettävissä" }, { status: 503 });
  }

  const dryRun = new URL(req.url).searchParams.get("dryRun") !== "false";
  const result = await runRetention({ dryRun, klinikId });
  if (!dryRun) {
    await writeAudit({
      action: "retention.run",
      entity: "system",
      klinikId: klinikId ?? null,
      ...(system ? { userId: null, userEmail: "cron" } : {}),
      detail: result,
    });
  }
  return NextResponse.json({ ok: true, ...result });
}
