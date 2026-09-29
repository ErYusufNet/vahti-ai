/**
 * Suoran tietokantapääsyn kirjaus ylläpitäjän pääsylokiin (AdminAccessLog).
 *
 * MILLOIN KÄYTETÄÄN: aina heti sen jälkeen, kun joku Vahti AI:n tiimistä on
 * avannut TUOTANTOkannan suoraan — psql, Prisma Studio, tietokantapalvelun
 * oma konsoli tai mikä tahansa muu tapa, joka ohittaa hallintatyökalun.
 * Hallintatyökalun (/api/admin/...) kautta tapahtuva pääsy kirjautuu itsestään;
 * suora pääsy EI, joten se kirjataan tällä käsin. Kirjaa jokainen istunto
 * erikseen, ja kerro syy (esim. tukipyynnön numero). Klinikka "all", jos
 * istunnossa käsiteltiin useaa klinikkaa tai kaikkia.
 *
 * Käyttö (projektin juuressa):
 *   node scripts/log-manual-db-access.js --email=<superadmin> --klinik=<id|all> \
 *     --action="psql: tukipyyntö #123" --reason="potilaan varaus puuttui kalenterista"
 *
 *   --email   pakollinen: superadmin-käyttäjän sähköposti (Kullanici, rol = superadmin)
 *   --klinik  valinnainen: klinikan id, tai "all" / tyhjä = koskee kaikkia klinikoita
 *   --action  pakollinen: mitä tehtiin ja millä työkalulla
 *   --reason  valinnainen mutta suositeltava: miksi
 *
 * Rivit erottuvat hallintatyökalun riveistä path-arvolla "manual:cli".
 */
const os = require("os");
const { PrismaClient } = require("@prisma/client");

const MANUAL_PATH = "manual:cli";

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    const m = arg.match(/^--([a-z]+)=(.*)$/s);
    if (!m) throw new Error(`Tuntematon argumentti: ${arg} (muoto --nimi=arvo)`);
    out[m[1]] = m[2].trim();
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const allowed = ["email", "klinik", "action", "reason"];
  const unknown = Object.keys(args).filter((k) => !allowed.includes(k));
  if (unknown.length) throw new Error(`Tuntemattomat argumentit: ${unknown.join(", ")}`);
  if (!args.email) throw new Error("--email vaaditaan");
  if (!args.action) throw new Error("--action vaaditaan");

  const prisma = new PrismaClient();
  try {
    const user = await prisma.kullanici.findUnique({
      where: { email: args.email.toLowerCase() },
      select: { id: true, email: true, rol: true },
    });
    if (!user || user.rol !== "superadmin") {
      throw new Error(`${args.email} ei ole superadmin-käyttäjä — kirjausta ei tehty.`);
    }

    const klinikId = !args.klinik || args.klinik === "all" ? null : args.klinik;
    let klinikNimi = "kaikki klinikat";
    if (klinikId) {
      const k = await prisma.klinik.findUnique({ where: { id: klinikId }, select: { ad: true } });
      if (!k) throw new Error(`Klinikkaa ${klinikId} ei löydy — tarkista id (tai käytä --klinik=all).`);
      klinikNimi = k.ad;
    }

    const row = await prisma.adminAccessLog.create({
      data: {
        superadminId: user.id,
        superadminEmail: user.email,
        klinikId,
        action: args.action,
        reason: args.reason || null,
        path: MANUAL_PATH,
        detail: { source: "manual-cli", osUser: os.userInfo().username, host: os.hostname() },
      },
    });

    console.log("OK — suora pääsy kirjattu AdminAccessLogiin:");
    console.log(`  id:       ${row.id}`);
    console.log(`  aika:     ${row.createdAt.toISOString()}`);
    console.log(`  kuka:     ${row.superadminEmail} (${row.superadminId})`);
    console.log(`  klinikka: ${klinikNimi}${klinikId ? ` (${klinikId})` : ""}`);
    console.log(`  toimi:    ${row.action}`);
    console.log(`  syy:      ${row.reason ?? "(ei annettu)"}`);
    console.log(`  path:     ${row.path}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("HATA:", err.message ?? err);
  process.exit(1);
});
