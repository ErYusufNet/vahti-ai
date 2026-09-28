import { NextResponse } from "next/server";
import { requireUser } from "@/lib/authz";
import { saveNotificationSettings } from "@/lib/clinic-settings";

/**
 * Randevu bildirim sistemi GÖREV A/D — POST /api/settings/notifications
 * Tallentaa klinikan ilmoitussähköpostin ja -puhelinnumeron.
 */
export async function POST(req: Request) {
  const { ctx, error } = await requireUser({ role: "admin" });
  if (error) return error;
  if (!ctx.klinikId) return NextResponse.json({ ok: false, backend: "mock" });

  const body = (await req.json().catch(() => ({}))) as {
    email?: unknown;
    phone?: unknown;
  };
  const email = String(body.email ?? "").trim() || null;
  const phone = String(body.phone ?? "").trim() || null;

  const res = await saveNotificationSettings(ctx.klinikId, {
    notificationEmail: email,
    notificationPhone: phone,
  });

  return NextResponse.json(res);
}
