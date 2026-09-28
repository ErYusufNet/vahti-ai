import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { saveNotificationSettings } from "@/lib/clinic-settings";

/**
 * Randevu bildirim sistemi GÖREV A/D — POST /api/settings/notifications
 * Tallentaa klinikan ilmoitussähköpostin ja -puhelinnumeron.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: "auth" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    email?: unknown;
    phone?: unknown;
  };
  const email = String(body.email ?? "").trim() || null;
  const phone = String(body.phone ?? "").trim() || null;

  const res = await saveNotificationSettings({
    notificationEmail: email,
    notificationPhone: phone,
  });

  return NextResponse.json(res);
}
