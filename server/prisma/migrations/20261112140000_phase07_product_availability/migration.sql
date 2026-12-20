-- AlterTable
ALTER TABLE "products" ADD COLUMN     "availableFrom" DATE,
ADD COLUMN     "availableUntil" DATE,
ADD COLUMN     "isAvailable" BOOLEAN NOT NULL DEFAULT true;
