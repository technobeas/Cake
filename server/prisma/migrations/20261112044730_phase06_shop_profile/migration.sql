-- CreateEnum
CREATE TYPE "ShopCheckoutMode" AS ENUM ('PICKUP_ONLY', 'DELIVERY_ONLY', 'BOTH');

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "address" TEXT,
ADD COLUMN     "bannerUrl" TEXT,
ADD COLUMN     "cancellationHours" INTEGER NOT NULL DEFAULT 48,
ADD COLUMN     "cancellationPolicy" TEXT,
ADD COLUMN     "checkoutMode" "ShopCheckoutMode" NOT NULL DEFAULT 'PICKUP_ONLY',
ADD COLUMN     "closingMinute" INTEGER NOT NULL DEFAULT 1260,
ADD COLUMN     "customCakeRequestsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "mapsUrl" TEXT,
ADD COLUMN     "minimumOrderPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "openingMinute" INTEGER NOT NULL DEFAULT 540,
ADD COLUMN     "pickupInstructions" TEXT,
ADD COLUMN     "pickupLocation" TEXT,
ADD COLUMN     "socialLinks" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "whatsapp" TEXT,
ADD COLUMN     "workingDays" INTEGER[] DEFAULT ARRAY[0, 2, 3, 4, 5, 6]::INTEGER[];

-- CreateTable
CREATE TABLE "shop_holidays" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_holidays_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shop_holidays_shopId_date_idx" ON "shop_holidays"("shopId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "shop_holidays_shopId_date_key" ON "shop_holidays"("shopId", "date");

-- AddForeignKey
ALTER TABLE "shop_holidays" ADD CONSTRAINT "shop_holidays_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
