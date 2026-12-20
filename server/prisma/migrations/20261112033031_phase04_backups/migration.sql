-- CreateEnum
CREATE TYPE "BackupKind" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BackupCheckStatus" AS ENUM ('UNVERIFIED', 'VALID', 'INVALID');

-- CreateTable
CREATE TABLE "platform_backups" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "kind" "BackupKind" NOT NULL DEFAULT 'MANUAL',
    "status" "BackupStatus" NOT NULL DEFAULT 'RUNNING',
    "format" TEXT NOT NULL DEFAULT 'custom',
    "databaseName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "checksumSha256" TEXT,
    "tableCount" INTEGER,
    "rowCounts" JSONB NOT NULL DEFAULT '{}',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "validationStatus" "BackupCheckStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "validatedAt" TIMESTAMP(3),
    "validationDetail" JSONB NOT NULL DEFAULT '{}',
    "restoreStatus" "BackupCheckStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "restoredAt" TIMESTAMP(3),
    "restoreDetail" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "lastDownloadedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_backups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_logs" (
    "id" TEXT NOT NULL,
    "backupId" TEXT,
    "level" TEXT NOT NULL DEFAULT 'info',
    "step" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_backups_filename_key" ON "platform_backups"("filename");

-- CreateIndex
CREATE INDEX "platform_backups_startedAt_idx" ON "platform_backups"("startedAt");

-- CreateIndex
CREATE INDEX "platform_backups_status_startedAt_idx" ON "platform_backups"("status", "startedAt");

-- CreateIndex
CREATE INDEX "backup_logs_backupId_createdAt_idx" ON "backup_logs"("backupId", "createdAt");

-- AddForeignKey
ALTER TABLE "platform_backups" ADD CONSTRAINT "platform_backups_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backup_logs" ADD CONSTRAINT "backup_logs_backupId_fkey" FOREIGN KEY ("backupId") REFERENCES "platform_backups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
