-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateTable
CREATE TABLE "Klinik" (
    "id" TEXT NOT NULL,
    "slug" TEXT,
    "ad" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "telefon" TEXT,
    "varayhteysNumero" TEXT,
    "notificationEmail" TEXT,
    "notificationPhone" TEXT,
    "sehir" TEXT,
    "ulke" TEXT NOT NULL DEFAULT 'FI',
    "sektor" TEXT,
    "aiDili" TEXT NOT NULL DEFAULT 'fi',
    "saatDilimi" TEXT NOT NULL DEFAULT 'Europe/Helsinki',
    "plan" TEXT NOT NULL DEFAULT 'essential',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Klinik_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallbackRequest" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "nimi" TEXT NOT NULL,
    "email" TEXT,
    "puhelin" TEXT,
    "aihe" TEXT,
    "viesti" TEXT NOT NULL,
    "tapa" TEXT NOT NULL DEFAULT 'teksti',
    "lahde" TEXT NOT NULL DEFAULT 'widget',
    "tila" TEXT NOT NULL DEFAULT 'uusi',
    "assignedToId" TEXT,
    "assignedToNimi" TEXT,
    "anonymizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallbackRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kullanici" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT,
    "ad" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "rol" TEXT NOT NULL DEFAULT 'staff',
    "passwordHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Kullanici_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "isim" TEXT,
    "dil" TEXT NOT NULL DEFAULT 'fi',
    "kaynakKanal" TEXT NOT NULL DEFAULT 'web_chat',
    "leadSkoru" INTEGER NOT NULL DEFAULT 0,
    "pipelineAsamasi" TEXT NOT NULL DEFAULT 'uusi',
    "puhelin" TEXT,
    "email" TEXT,
    "sonYhteysAika" TIMESTAMP(3),
    "anonymizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Konusma" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "kanal" TEXT NOT NULL,
    "mesajlar" JSONB NOT NULL DEFAULT '[]',
    "anonymizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Konusma_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeEntry" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "palvelu" TEXT NOT NULL,
    "kategoria" TEXT NOT NULL,
    "hinta" TEXT NOT NULL DEFAULT '',
    "kesto" TEXT NOT NULL DEFAULT '',
    "tiedot" TEXT NOT NULL,
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "leadId" TEXT,
    "potilaanNimi" TEXT NOT NULL,
    "palvelu" TEXT NOT NULL,
    "alkaa" TIMESTAMP(3) NOT NULL,
    "kestoMin" INTEGER NOT NULL DEFAULT 30,
    "puhelin" TEXT,
    "yhteystieto" TEXT,
    "calendarEventId" TEXT,
    "lahde" TEXT NOT NULL DEFAULT 'agent',
    "muistutettu" BOOLEAN NOT NULL DEFAULT false,
    "calendarSyncStatus" TEXT NOT NULL DEFAULT 'not_configured',
    "tila" TEXT NOT NULL DEFAULT 'varattu',
    "korvattuAjallaId" TEXT,
    "anonymizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageLog" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "tip" TEXT NOT NULL,
    "miktar" DOUBLE PRECISION NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowRun" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "matched" INTEGER NOT NULL DEFAULT 0,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "detail" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "WorkflowRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Waitlist" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "potilaanNimi" TEXT NOT NULL,
    "palvelu" TEXT NOT NULL,
    "yhteystieto" TEXT,
    "toive" TEXT,
    "prioriteetti" INTEGER NOT NULL DEFAULT 0,
    "tila" TEXT NOT NULL DEFAULT 'odottaa',
    "appointmentId" TEXT,
    "anonymizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessHours" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT NOT NULL,
    "viikonpaiva" INTEGER NOT NULL,
    "avaa" TEXT NOT NULL,
    "sulkee" TEXT NOT NULL,

    CONSTRAINT "BusinessHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "klinikId" TEXT,
    "userId" TEXT,
    "userEmail" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAccessLog" (
    "id" TEXT NOT NULL,
    "superadminId" TEXT NOT NULL,
    "superadminEmail" TEXT NOT NULL,
    "klinikId" TEXT,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "path" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Klinik_slug_key" ON "Klinik"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Klinik_email_key" ON "Klinik"("email");

-- CreateIndex
CREATE INDEX "CallbackRequest_klinikId_createdAt_idx" ON "CallbackRequest"("klinikId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Kullanici_email_key" ON "Kullanici"("email");

-- CreateIndex
CREATE INDEX "Kullanici_klinikId_idx" ON "Kullanici"("klinikId");

-- CreateIndex
CREATE INDEX "Lead_klinikId_idx" ON "Lead"("klinikId");

-- CreateIndex
CREATE INDEX "Lead_klinikId_pipelineAsamasi_idx" ON "Lead"("klinikId", "pipelineAsamasi");

-- CreateIndex
CREATE INDEX "Konusma_leadId_idx" ON "Konusma"("leadId");

-- CreateIndex
CREATE INDEX "KnowledgeEntry_klinikId_idx" ON "KnowledgeEntry"("klinikId");

-- CreateIndex
CREATE INDEX "Appointment_klinikId_idx" ON "Appointment"("klinikId");

-- CreateIndex
CREATE INDEX "Appointment_alkaa_idx" ON "Appointment"("alkaa");

-- CreateIndex
CREATE INDEX "Appointment_klinikId_alkaa_idx" ON "Appointment"("klinikId", "alkaa");

-- CreateIndex
CREATE INDEX "UsageLog_klinikId_tip_tarih_idx" ON "UsageLog"("klinikId", "tip", "tarih");

-- CreateIndex
CREATE INDEX "WorkflowRun_workflowId_executedAt_idx" ON "WorkflowRun"("workflowId", "executedAt");

-- CreateIndex
CREATE INDEX "Waitlist_klinikId_tila_idx" ON "Waitlist"("klinikId", "tila");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessHours_klinikId_viikonpaiva_key" ON "BusinessHours"("klinikId", "viikonpaiva");

-- CreateIndex
CREATE INDEX "AuditLog_klinikId_createdAt_idx" ON "AuditLog"("klinikId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AdminAccessLog_klinikId_createdAt_idx" ON "AdminAccessLog"("klinikId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAccessLog_superadminId_createdAt_idx" ON "AdminAccessLog"("superadminId", "createdAt");

-- AddForeignKey
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kullanici" ADD CONSTRAINT "Kullanici_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Konusma" ADD CONSTRAINT "Konusma_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntry" ADD CONSTRAINT "KnowledgeEntry_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageLog" ADD CONSTRAINT "UsageLog_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Waitlist" ADD CONSTRAINT "Waitlist_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessHours" ADD CONSTRAINT "BusinessHours_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAccessLog" ADD CONSTRAINT "AdminAccessLog_klinikId_fkey" FOREIGN KEY ("klinikId") REFERENCES "Klinik"("id") ON DELETE SET NULL ON UPDATE CASCADE;

