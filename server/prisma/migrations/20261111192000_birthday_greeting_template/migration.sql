-- Phase 24: attribute an issued birthday coupon to the offer it came from

ALTER TABLE "birthday_greetings"
  ADD COLUMN "templateId" TEXT;

CREATE INDEX "birthday_greetings_shopId_templateId_idx"
  ON "birthday_greetings"("shopId", "templateId");
