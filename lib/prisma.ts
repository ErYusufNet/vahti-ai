import { PrismaClient } from "@prisma/client";

/**
 * Tuotannossa tietokantayhteys vaaditaan salattuna (TLS): jos DATABASE_URL:ssa
 * ei ole sslmode=require / verify-ca / verify-full, lisätään sslmode=require.
 * Kehityksessä (localhost-Postgres ilman TLS:ää) URL:ia ei muuteta.
 *
 * HUOM: tämä koskee sovelluksen yhteyksiä. Prisma CLI (db push / migrate) lukee
 * DATABASE_URL:n sellaisenaan → kirjoita sslmode=require myös itse tuotannon URL:iin.
 */
const SECURE_SSL_MODES = ["require", "verify-ca", "verify-full"];

export function enforceSsl(url: string | undefined, production = process.env.NODE_ENV === "production") {
  if (!url || !production) return url;
  try {
    const u = new URL(url);
    if (SECURE_SSL_MODES.includes(u.searchParams.get("sslmode") ?? "")) return url;
    console.warn("[prisma] DATABASE_URL ilman sslmode=require — pakotetaan TLS tuotannossa.");
    u.searchParams.set("sslmode", "require");
    return u.toString();
  } catch {
    return url; // virheellinen URL → Prisma antaa oman virheensä
  }
}

/**
 * Prisma-clientin singleton. Estää yhteyksien ehtymisen kehityksessä, kun
 * Next.js:n hot reload ajaa moduulit uudelleen.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const url = enforceSsl(process.env.DATABASE_URL);

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient(url ? { datasources: { db: { url } } } : undefined);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
