-- AlterTable
ALTER TABLE "Klinik" ADD COLUMN     "arvosteluAjoitus" TEXT NOT NULL DEFAULT 'same_day',
ADD COLUMN     "googleReviewUrl" TEXT,
ADD COLUMN     "kontrollikutsuKk" INTEGER NOT NULL DEFAULT 12;

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "kontrollikutsuAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "arvosteluKysyttyAt" TIMESTAMP(3),
ADD COLUMN     "arvosteluVastaus" TEXT,
ADD COLUMN     "esivalmisteluLahetetty" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "jalkihoitoLahetetty" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "jalkihoitoViimeksiAt" TIMESTAMP(3),
ADD COLUMN     "valmiusKysyttyAt" TIMESTAMP(3),
ADD COLUMN     "valmiusVastaus" TEXT;

-- CreateTable
CREATE TABLE "HoitoOhje" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "tyyppi" TEXT NOT NULL,
    "palvelu" TEXT NOT NULL,
    "ohje" TEXT NOT NULL,
    "paivat" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "hyvaksytty" BOOLEAN NOT NULL DEFAULT false,
    "hyvaksyttyAt" TIMESTAMP(3),
    "hyvaksyja" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HoitoOhje_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HoitoOhje_klinikId_tyyppi_idx" ON "HoitoOhje"("klinikId", "tyyppi");

-- AddForeignKey
ALTER TABLE "HoitoOhje" ADD CONSTRAINT "HoitoOhje_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

