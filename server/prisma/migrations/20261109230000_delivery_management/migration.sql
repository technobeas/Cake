-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "deliveryDate" DATE,
ADD COLUMN     "deliveryWindow" TEXT;

-- CreateTable
CREATE TABLE "delivery_zones" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "feePaise" INTEGER NOT NULL DEFAULT 0,
    "minOrderPaise" INTEGER NOT NULL DEFAULT 0,
    "freeAbovePaise" INTEGER,
    "etaMinutes" INTEGER NOT NULL DEFAULT 120,
    "preparationLeadDays" INTEGER NOT NULL DEFAULT 3,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_zones_shopId_isActive_idx" ON "delivery_zones"("shopId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_zones_shopId_pincode_key" ON "delivery_zones"("shopId", "pincode");

-- CreateIndex
CREATE INDEX "orders_deliveryDate_idx" ON "orders"("deliveryDate");

-- AddForeignKey
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
