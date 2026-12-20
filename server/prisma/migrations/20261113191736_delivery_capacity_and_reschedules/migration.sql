-- CreateEnum
CREATE TYPE "RescheduleRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "deliveryWindowId" TEXT;

-- AlterTable
ALTER TABLE "pickup_windows" ADD COLUMN     "deliveryCapacity" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "deliveryEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "deliveryDailyCapacity" INTEGER;

-- CreateTable
CREATE TABLE "delivery_reservations" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "deliveryDate" DATE NOT NULL,
    "windowId" TEXT NOT NULL,
    "orderId" TEXT,
    "status" "ReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_reschedule_requests" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestedFulfilment" "FulfilmentType" NOT NULL,
    "requestedDate" DATE NOT NULL,
    "requestedWindowId" TEXT,
    "requestedWindowLabel" TEXT,
    "requestedAddress" JSONB,
    "note" TEXT,
    "status" "RescheduleRequestStatus" NOT NULL DEFAULT 'PENDING',
    "adminNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "order_reschedule_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_reservations_orderId_key" ON "delivery_reservations"("orderId");
CREATE INDEX "orders_deliveryWindowId_idx" ON "orders"("deliveryWindowId");

-- CreateIndex
CREATE INDEX "delivery_reservations_shopId_deliveryDate_windowId_idx" ON "delivery_reservations"("shopId", "deliveryDate", "windowId");

-- CreateIndex
CREATE INDEX "delivery_reservations_status_expiresAt_idx" ON "delivery_reservations"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "order_reschedule_requests_shopId_status_idx" ON "order_reschedule_requests"("shopId", "status");

-- CreateIndex
CREATE INDEX "order_reschedule_requests_orderId_status_idx" ON "order_reschedule_requests"("orderId", "status");

-- AddForeignKey
ALTER TABLE "delivery_reservations" ADD CONSTRAINT "delivery_reservations_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_reservations" ADD CONSTRAINT "delivery_reservations_windowId_fkey" FOREIGN KEY ("windowId") REFERENCES "pickup_windows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_reservations" ADD CONSTRAINT "delivery_reservations_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_reschedule_requests" ADD CONSTRAINT "order_reschedule_requests_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_reschedule_requests" ADD CONSTRAINT "order_reschedule_requests_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_deliveryWindowId_fkey" FOREIGN KEY ("deliveryWindowId") REFERENCES "pickup_windows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill the delivery window for existing delivery orders from the shared
-- window label, then reserve their slot so capacity starts from real demand.
UPDATE "orders" AS o
SET "deliveryWindowId" = w."id"
FROM "pickup_windows" AS w
WHERE o."fulfilment" = 'DELIVERY'
  AND o."deliveryDate" IS NOT NULL
  AND o."deliveryWindow" IS NOT NULL
  AND w."shopId" = o."shopId"
  AND w."label" = o."deliveryWindow";

INSERT INTO "delivery_reservations" (
    "id", "shopId", "deliveryDate", "windowId", "orderId", "status", "expiresAt", "createdAt"
)
SELECT
    'dr_' || md5(o."id"),
    o."shopId",
    o."deliveryDate",
    o."deliveryWindowId",
    o."id",
    'CONFIRMED',
    NULL,
    CURRENT_TIMESTAMP
FROM "orders" AS o
WHERE o."fulfilment" = 'DELIVERY'
  AND o."deliveryDate" IS NOT NULL
  AND o."deliveryWindowId" IS NOT NULL
  AND o."status" NOT IN ('CANCELLED', 'REFUNDED');
