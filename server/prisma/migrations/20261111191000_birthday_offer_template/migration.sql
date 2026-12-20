-- Phase 24: mark the reusable birthday offer separate from issued coupons

ALTER TABLE "coupons"
  ADD COLUMN "birthdayTemplate" BOOLEAN NOT NULL DEFAULT false;
