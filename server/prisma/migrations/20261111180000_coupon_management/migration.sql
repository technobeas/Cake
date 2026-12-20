-- Phase 23: coupon administration and eligibility rules

ALTER TABLE "coupons"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "perCustomerLimit" INTEGER,
  ADD COLUMN "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "newCustomerOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "birthdayOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "eligibleProductIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "eligibleCategoryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "coupons_shopId_createdAt_idx" ON "coupons"("shopId", "createdAt");
