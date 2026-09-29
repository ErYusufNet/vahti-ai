/**
 * Tek seferlik: superadmin test kullanıcısı oluşturur/günceller.
 * Çalıştır (proje kökünde, Windows terminalinde):
 *   node scripts/create-superadmin.js
 */
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

// E-posta ve şifreyi ortam değişkeninden oku — gerçek değerleri koda YAZMA,
// hele commit'leme. Örnek (PowerShell): $env:SUPERADMIN_EMAIL="..."; $env:SUPERADMIN_PASSWORD="..."
const EMAIL = process.env.SUPERADMIN_EMAIL;
const PASSWORD = process.env.SUPERADMIN_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error("HATA: SUPERADMIN_EMAIL ve SUPERADMIN_PASSWORD ortam değişkenleri gerekli.");
  console.error('Örnek: SUPERADMIN_EMAIL=... SUPERADMIN_PASSWORD=... node scripts/create-superadmin.js');
  process.exit(1);
}

async function main() {
  const prisma = new PrismaClient();
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await prisma.kullanici.upsert({
    where: { email: EMAIL },
    update: { rol: "superadmin", passwordHash },
    create: {
      email: EMAIL,
      ad: "Superadmin (test)",
      rol: "superadmin",
      passwordHash,
      klinikId: null,
    },
  });
  console.log("OK:", { id: user.id, email: user.email, rol: user.rol });
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("HATA:", err);
  process.exit(1);
});
