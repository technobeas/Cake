-- CreateEnum
CREATE TYPE "KitchenStatus" AS ENUM ('QUEUED', 'PREPARING', 'DECORATING', 'QUALITY_CHECK', 'READY');

-- CreateEnum
CREATE TYPE "KitchenPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- AlterTable
ALTER TABLE "orders"
  ADD COLUMN "kitchenStatus" "KitchenStatus" NOT NULL DEFAULT 'QUEUED',
  ADD COLUMN "kitchenPriority" "KitchenPriority" NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN "ingredientsChecked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "kitchenStartedAt" TIMESTAMP(3),
  ADD COLUMN "decoratingStartedAt" TIMESTAMP(3),
  ADD COLUMN "qualityCheckedAt" TIMESTAMP(3),
  ADD COLUMN "kitchenReadyAt" TIMESTAMP(3);

-- Backfill kitchen state for orders already in production.
UPDATE "orders"
SET "kitchenStatus" = 'PREPARING'
WHERE "status" = 'PREPARING';

UPDATE "orders"
SET "kitchenStatus" = 'READY'
WHERE "status" = 'READY';

-- CreateIndex
CREATE INDEX "orders_shopId_kitchenStatus_idx" ON "orders"("shopId", "kitchenStatus");
