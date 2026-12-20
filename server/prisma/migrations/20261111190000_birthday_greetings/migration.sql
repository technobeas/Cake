-- Phase 24: birthday greetings, generated coupons and campaign preparation

CREATE TYPE "BirthdayGreetingStatus" AS ENUM ('PREPARED', 'SENT');

CREATE TABLE "birthday_greetings" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "couponId" TEXT NOT NULL,
  "birthdayDate" DATE NOT NULL,
  "status" "BirthdayGreetingStatus" NOT NULL DEFAULT 'PREPARED',
  "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
  "message" TEXT NOT NULL,
  "createdByUserId" TEXT,
  "sentAt" TIMESTAMP(3),
  "redeemedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "birthday_greetings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "birthday_greetings_shopId_customerId_birthdayDate_key"
  ON "birthday_greetings"("shopId", "customerId", "birthdayDate");
CREATE INDEX "birthday_greetings_shopId_birthdayDate_idx"
  ON "birthday_greetings"("shopId", "birthdayDate");
CREATE INDEX "birthday_greetings_shopId_status_idx"
  ON "birthday_greetings"("shopId", "status");
CREATE INDEX "birthday_greetings_couponId_idx" ON "birthday_greetings"("couponId");

ALTER TABLE "birthday_greetings"
  ADD CONSTRAINT "birthday_greetings_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "birthday_greetings"
  ADD CONSTRAINT "birthday_greetings_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "birthday_greetings"
  ADD CONSTRAINT "birthday_greetings_couponId_fkey"
  FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
