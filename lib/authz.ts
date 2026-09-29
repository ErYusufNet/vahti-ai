/**
 * Pääsynhallinta: kuka on kirjautunut, mihin klinikkaan hän kuuluu ja millä roolilla.
 *
 * Monivuokralaisuuden (multi-tenant) periaate: kirjautuneen käyttäjän klinikka
 * luetaan AINA tietokannasta (Kullanici.klinikId) — ei pyynnöstä eikä JWT:stä —
 * joten käyttäjä ei voi valita toisen klinikan tietoja. Ilman klinikkaa ei näy mitään.
 *
 * Demo-tunnus (demo@vahti.ai, ei tietokantariviä) näkee demoklinikan eli
 * tietokannan ensimmäisen klinikan — sama kuin ennen tätä muutosta.
 */
import { cache } from "react";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isDbAvailable } from "./db";
import { prisma } from "./prisma";
import { clinic as MOCK_CLINIC } from "./mock/data";

/**
 * "superadmin" = Vahti AI:n ylläpito. EI ole klinikan admin: ei läpäise
 * requireUser({ role: "admin" }) -tarkistusta eikä näe klinikan dataa tavallisten
 * reittien kautta. Klinikoiden välinen pääsy vain lib/admin-access.ts:n kautta,
 * joka kirjaa jokaisen pääsyn AdminAccessLog-tauluun.
 */
export type Role = "admin" | "staff" | "superadmin";

export type AuthContext = {
  userId: string;
  email: string | null;
  role: Role;
  /** null = käyttäjällä ei ole klinikkaa (tai DB ei ole käytettävissä) → ei pääsyä potilastietoihin. */
  klinikId: string | null;
  demo: boolean;
};

/** Vanhat rooliarvot ("omistaja", "uye", ...) → admin | staff; "superadmin" sellaisenaan. */
export function normalizeRole(rol: string | null | undefined): Role {
  if (rol === "superadmin") return "superadmin";
  return rol === "admin" || rol === "omistaja" ? "admin" : "staff";
}

/**
 * Nykyisen pyynnön käyttäjä. null = ei istuntoa, tai kutsu tulee pyynnön
 * ulkopuolelta (cron) jossa istuntoa ei ole. Välimuistissa pyynnön ajan.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  let session;
  try {
    session = await auth();
  } catch {
    return null; // esim. cron-ajo: ei pyyntökontekstia
  }
  const user = session?.user;
  if (!user?.id) return null;

  const dbUp = await isDbAvailable();

  if (user.id === "demo") {
    const first = dbUp ? await prisma.klinik.findFirst({ select: { id: true } }).catch(() => null) : null;
    return { userId: "demo", email: user.email ?? null, role: "admin", klinikId: first?.id ?? null, demo: true };
  }

  if (!dbUp) return { userId: user.id, email: user.email ?? null, role: "staff", klinikId: null, demo: false };
  const row = await prisma.kullanici
    .findUnique({ where: { id: user.id }, select: { klinikId: true, rol: true, email: true } })
    .catch(() => null);
  // Käyttäjä poistettu / haku epäonnistui → ei klinikkaa (EI pudota julkiseen oletusklinikkaan).
  if (!row) return { userId: user.id, email: user.email ?? null, role: "staff", klinikId: null, demo: false };
  return { userId: user.id, email: row.email, role: normalizeRole(row.rol), klinikId: row.klinikId, demo: false };
});

/**
 * API-reittien portti. Palauttaa joko kontekstin tai valmiin virhevastauksen:
 *   401 = ei kirjautunut, 403 = väärä rooli.
 * `needClinic` (oletus true) vaatii, että käyttäjällä on klinikka — paitsi jos
 * DB puuttuu kokonaan (mock-tila), jolloin reitti hoitaa mock-vastauksen itse.
 */
export async function requireUser(
  opts: { role?: Role; needClinic?: boolean } = {},
): Promise<{ ctx: AuthContext; error?: never } | { ctx?: never; error: NextResponse }> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: NextResponse.json({ ok: false, error: "auth" }, { status: 401 }) };
  if (opts.role === "admin" && ctx.role !== "admin") {
    return { error: NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 }) };
  }
  if ((opts.needClinic ?? true) && !ctx.klinikId && (await isDbAvailable())) {
    return { error: NextResponse.json({ ok: false, error: "no-clinic" }, { status: 403 }) };
  }
  return { ctx };
}

/**
 * Minkä klinikan tietoja lib-funktiot käsittelevät tässä kutsussa:
 *  - kirjautunut käyttäjä → HÄNEN klinikkansa (tai null → ei mitään)
 *  - ei istuntoa (julkinen agentti, webhookit, cron) → ensimmäinen klinikka.
 *    HUOM: tämä on vanha yhden klinikan oletus. Ennen useaa oikeaa klinikkaa
 *    webhookit pitää ohjata klinikalle vastaanottavan numeron / slugin perusteella.
 */
export async function currentKlinikId(): Promise<string | null> {
  const ctx = await getAuthContext();
  if (ctx) return ctx.klinikId;
  const first = await prisma.klinik.findFirst({ select: { id: true } });
  return first?.id ?? null;
}

/**
 * Kuten currentKlinikId, mutta julkisessa/järjestelmäkutsussa luo demoklinikan,
 * jos tietokannassa ei vielä ole yhtään (vanha käytös). Kirjautuneelle käyttäjälle
 * EI koskaan luoda eikä valita toista klinikkaa.
 */
export async function currentOrSeedKlinikId(): Promise<string | null> {
  if (await getAuthContext()) return currentKlinikId();
  const id = await currentKlinikId();
  if (id) return id;
  const created = await prisma.klinik.create({
    data: {
      ad: MOCK_CLINIC.ad,
      email: MOCK_CLINIC.email,
      telefon: MOCK_CLINIC.telefon,
      sehir: MOCK_CLINIC.sehir,
      ulke: MOCK_CLINIC.ulke,
      sektor: MOCK_CLINIC.sektor,
    },
    select: { id: true },
  });
  return created.id;
}
