/**
 * Tarkastusloki (AuditLog-taulu): kuka, milloin, mikä toimi, mihin tietueeseen.
 * Toistaiseksi vain kriittiset toimet — ajanvarauksen luonti/peruutus,
 * potilastietojen katselu ja säilytysajot.
 *
 * Kirjaus ei koskaan kaada varsinaista toimintoa: virhe (tai puuttuva DB)
 * vain kirjataan konsoliin.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { isDbAvailable } from "./db";

export type AuditAction =
  | "appointment.create"
  | "appointment.cancel"
  | "patient.view"
  | "retention.run"
  | "conversation.takeover";

export type AuditEntry = {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  klinikId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  detail?: unknown;
};

export async function writeAudit(entry: AuditEntry): Promise<void> {
  try {
    if (!(await isDbAvailable())) return;
    // Käyttäjä pyynnöstä, jos kutsuja ei antanut sitä (dynaaminen import: cron-ajossa ei auth-kontekstia).
    let { userId, userEmail, klinikId } = entry;
    if (userId === undefined) {
      const { getAuthContext } = await import("./authz");
      const ctx = await getAuthContext();
      userId = ctx?.userId ?? null;
      userEmail ??= ctx?.email ?? null;
      if (klinikId === undefined) klinikId = ctx?.klinikId ?? null;
    }
    await prisma.auditLog.create({
      data: {
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        klinikId: klinikId ?? null,
        userId: userId ?? null,
        userEmail: userEmail ?? null,
        detail: (entry.detail ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    console.warn("[audit] kirjaus epäonnistui:", err);
  }
}
