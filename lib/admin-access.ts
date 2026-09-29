/**
 * Ylläpitäjän (superadmin) klinikoiden välinen pääsy + pääsyloki.
 *
 * SÄÄNTÖ: jokainen reitti tai sivu, joka näyttää tai muuttaa usean klinikan /
 * muun kuin oman klinikan dataa, kulkee withAdminAccess()-kutsun kautta. Se
 *   1) vaatii superadmin-roolin (muuten 404 — reitin olemassaoloa ei paljasteta),
 *   2) kirjaa AdminAccessLog-rivin: kuka, milloin, mikä klinikka, mikä toimi, miksi,
 *   3) vasta sitten suorittaa varsinaisen haun.
 * Jos lokin kirjoitus epäonnistuu, dataa EI palauteta (fail closed): lokiton
 * pääsy ei ole sallittu.
 *
 * Syy (reason) on valinnainen: `?reason=` tai `x-access-reason`-otsake.
 */
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getAuthContext, type AuthContext } from "./authz";
import { prisma } from "./prisma";

export type AdminAccessInfo = {
  /** Kohdeklinikka; null = kaikkia klinikoita koskeva näkymä. */
  klinikId: string | null;
  action: string;
  path: string;
  reason?: string | null;
  detail?: unknown;
};

/** Superadmin-konteksti tai null (ei kirjautunut / väärä rooli). */
export async function getSuperadmin(): Promise<AuthContext | null> {
  const ctx = await getAuthContext();
  return ctx?.role === "superadmin" ? ctx : null;
}

/** Kirjaa pääsyn. Heittää virheen, jos kirjaus ei onnistu (kutsuja ei saa jatkaa). */
export async function logAdminAccess(ctx: AuthContext, info: AdminAccessInfo): Promise<void> {
  await prisma.adminAccessLog.create({
    data: {
      superadminId: ctx.userId,
      superadminEmail: ctx.email ?? "",
      klinikId: info.klinikId,
      action: info.action,
      reason: info.reason?.trim().slice(0, 500) || null,
      path: info.path,
      detail: (info.detail ?? {}) as Prisma.InputJsonValue,
    },
  });
}

export function reasonFrom(req: Request): string | null {
  return req.headers.get("x-access-reason") ?? new URL(req.url).searchParams.get("reason");
}

/**
 * API-reittien kääre klinikoiden väliselle pääsylle. `klinikId` on kohdeklinikka
 * (tai null koko listalle). Palauttaa handlerin JSON-tuloksen.
 */
export async function withAdminAccess<T>(
  req: Request,
  info: { klinikId: string | null; action: string; detail?: unknown },
  handler: (ctx: AuthContext) => Promise<T>,
): Promise<NextResponse> {
  const ctx = await getSuperadmin();
  if (!ctx) return NextResponse.json({ error: "not-found" }, { status: 404 });

  const url = new URL(req.url);
  try {
    await logAdminAccess(ctx, {
      ...info,
      path: url.pathname + url.search,
      reason: reasonFrom(req),
    });
  } catch (err) {
    console.error("[admin-access] lokin kirjoitus epäonnistui — pääsy estetty:", err);
    return NextResponse.json({ error: "access-log-failed" }, { status: 503 });
  }
  return NextResponse.json(await handler(ctx));
}
