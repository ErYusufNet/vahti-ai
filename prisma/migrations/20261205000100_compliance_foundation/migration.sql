-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "consentSource" TEXT,
ADD COLUMN     "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "optOut" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "optOutAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Konusma" ADD COLUMN     "humanTakeover" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "takeoverAt" TIMESTAMP(3);

