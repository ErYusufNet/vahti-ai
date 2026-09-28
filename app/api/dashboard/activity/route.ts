import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { listRecentActivity, type ActivityType } from "@/lib/activity";

const VALID_TYPES: ActivityType[] = ["appointment", "lead", "missed_call"];

/**
 * Randevu bildirim sistemi GÖREV B/C — GET /api/dashboard/activity
 * Pollattava endpoint: uusimmat ajanvaraukset/liidit/yhteydenottopyynnöt.
 * Query: ?types=appointment,lead&limit=10
 */
export async function GET(req: Request) {
  // Kirjautunut + oma klinikka; listRecentActivity rajaa kyselyn käyttäjän klinikkaan.
  const { error } = await requireUser();
  if (error) return error;

  const url = new URL(req.url);
  const typesParam = url.searchParams.get("types");
  const types = typesParam
    ? (typesParam.split(",").filter((t) => VALID_TYPES.includes(t as ActivityType)) as ActivityType[])
    : undefined;
  const limit = Math.min(Number(url.searchParams.get("limit")) || 10, 50);

  const result = await listRecentActivity({ types, limit });
  return NextResponse.json(result);
}
