/**
 * Demoklinikka paikalliseen kehityskantaan: 1 klinikka, 2 käyttäjää (admin + staff),
 * 3 liidiä ja 3 ajanvarausta. Kaikki nimet ja numerot ovat keksittyjä.
 *
 * Idempotentti: klinikka ja käyttäjät upsertataan sähköpostin mukaan, liidit ja
 * ajat kiinteillä id:illä — uudelleenajo päivittää samat rivit, ei luo kopioita.
 *
 * Käyttö (projektin juuressa):
 *   node scripts/seed-demo-clinic.js
 *   DEMO_SEED_PASSWORD=... node scripts/seed-demo-clinic.js   # käyttäjille salasana
 *
 * Salasanaa ei ole kovakoodattu: ilman DEMO_SEED_PASSWORDia käyttäjät luodaan
 * ilman salasanaa (eivät voi kirjautua). EI tuotantoon.
 */
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const CLINIC_EMAIL = "demo-klinikka@vahti.test";
const DAY = 24 * 3600 * 1000;

const USERS = [
  { email: "admin@demo-klinikka.vahti.test", ad: "Aino Admin (demo)", rol: "admin" },
  { email: "staff@demo-klinikka.vahti.test", ad: "Sami Staff (demo)", rol: "staff" },
];

const LEADS = [
  { id: "demo-lead-1", isim: "Matti Meikäläinen (demo)", puhelin: "+358400000001", kaynakKanal: "whatsapp", pipelineAsamasi: "kuuma", leadSkoru: 80 },
  { id: "demo-lead-2", isim: "Liisa Esimerkki (demo)", puhelin: "+358400000002", kaynakKanal: "web_chat", pipelineAsamasi: "uusi", leadSkoru: 40 },
  { id: "demo-lead-3", isim: "Pekka Testinen (demo)", puhelin: "+358400000003", kaynakKanal: "voice", pipelineAsamasi: "ajanvaraus", leadSkoru: 95 },
];

// alkaa = nyt + päivää (klo 10.00 UTC)
const APPOINTMENTS = [
  { id: "demo-appt-1", leadId: "demo-lead-3", potilaanNimi: "Pekka Testinen (demo)", puhelin: "+358400000003", palvelu: "Tarkastus", days: 2 },
  { id: "demo-appt-2", leadId: "demo-lead-1", potilaanNimi: "Matti Meikäläinen (demo)", puhelin: "+358400000001", palvelu: "Implanttiarvio", days: 5 },
  { id: "demo-appt-3", leadId: null, potilaanNimi: "Kaisa Kokeilu (demo)", puhelin: "+358400000004", palvelu: "Hammaskiven poisto", days: -3 },
];

function atTen(daysFromNow) {
  const d = new Date(Date.now() + daysFromNow * DAY);
  d.setUTCHours(10, 0, 0, 0);
  return d;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const clinic = await prisma.klinik.upsert({
      where: { email: CLINIC_EMAIL },
      update: {},
      create: {
        ad: "Demo Hammasklinikka Aurora",
        email: CLINIC_EMAIL,
        slug: "demo-aurora",
        sehir: "Helsinki",
        sektor: "hammas",
      },
    });

    const passwordHash = process.env.DEMO_SEED_PASSWORD
      ? await bcrypt.hash(process.env.DEMO_SEED_PASSWORD, 10)
      : null;
    for (const u of USERS) {
      await prisma.kullanici.upsert({
        where: { email: u.email },
        update: { klinikId: clinic.id, rol: u.rol, ...(passwordHash ? { passwordHash } : {}) },
        create: { ...u, klinikId: clinic.id, passwordHash },
      });
    }

    for (const { id, ...l } of LEADS) {
      const data = { ...l, klinikId: clinic.id, sonYhteysAika: new Date() };
      await prisma.lead.upsert({ where: { id }, update: data, create: { id, ...data } });
    }

    for (const { id, days, ...a } of APPOINTMENTS) {
      const data = { ...a, klinikId: clinic.id, yhteystieto: a.puhelin, alkaa: atTen(days), lahde: "manual" };
      await prisma.appointment.upsert({ where: { id }, update: data, create: { id, ...data } });
    }

    const counts = {
      kullanici: await prisma.kullanici.count({ where: { klinikId: clinic.id } }),
      lead: await prisma.lead.count({ where: { klinikId: clinic.id } }),
      appointment: await prisma.appointment.count({ where: { klinikId: clinic.id } }),
    };
    console.log("OK:", { klinikId: clinic.id, ad: clinic.ad, ...counts });
    if (!passwordHash) console.log("Huom: DEMO_SEED_PASSWORD puuttui — käyttäjillä ei ole salasanaa.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("HATA:", err);
  process.exit(1);
});
