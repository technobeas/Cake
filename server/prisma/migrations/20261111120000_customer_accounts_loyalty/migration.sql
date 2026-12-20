-- Phase 15 & 16: customer accounts, consents, addresses, loyalty and referrals

CREATE TYPE "ConsentType" AS ENUM ('TERMS', 'PRIVACY', 'MARKETING', 'BIRTHDAY', 'PUSH', 'TRANSACTIONAL');
CREATE TYPE "LoyaltyTransactionType" AS ENUM ('EARN', 'REDEEM', 'ADJUST', 'REVERSAL');
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'QUALIFIED', 'REWARDED', 'CANCELLED');
CREATE TYPE "DeletionRequestStatus" AS ENUM ('PENDING', 'PROCESSED', 'REJECTED');

ALTER TABLE "customer_profiles"
  ADD COLUMN "birthday" DATE,
  ADD COLUMN "referralCode" TEXT,
  ADD COLUMN "referredByCustomerId" TEXT,
  ADD COLUMN "deletionRequestedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "customer_profiles_shopId_userId_key" ON "customer_profiles"("shopId", "userId");
CREATE UNIQUE INDEX "customer_profiles_shopId_referralCode_key" ON "customer_profiles"("shopId", "referralCode");
CREATE INDEX "customer_profiles_birthday_idx" ON "customer_profiles"("birthday");

ALTER TABLE "customer_profiles"
  ADD CONSTRAINT "customer_profiles_referredByCustomerId_fkey"
  FOREIGN KEY ("referredByCustomerId") REFERENCES "customer_profiles"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "orders"
  ADD COLUMN "loyaltyDiscountPaise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "loyaltyPointsRedeemed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "loyaltyPointsAwarded" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "password_reset_tokens" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "password_reset_tokens"("tokenHash");
CREATE INDEX "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");
CREATE INDEX "password_reset_tokens_expiresAt_idx" ON "password_reset_tokens"("expiresAt");
ALTER TABLE "password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "customer_consents" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "type" "ConsentType" NOT NULL,
  "granted" BOOLEAN NOT NULL,
  "policyVersion" TEXT NOT NULL DEFAULT '2026-11-01',
  "source" TEXT NOT NULL DEFAULT 'account',
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_consents_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customer_consents_shopId_customerId_type_createdAt_idx"
  ON "customer_consents"("shopId", "customerId", "type", "createdAt");
ALTER TABLE "customer_consents"
  ADD CONSTRAINT "customer_consents_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_consents"
  ADD CONSTRAINT "customer_consents_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "customer_addresses" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "label" TEXT NOT NULL DEFAULT 'Home',
  "recipient" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT NOT NULL,
  "landmark" TEXT,
  "city" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "instructions" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customer_addresses_shopId_customerId_idx" ON "customer_addresses"("shopId", "customerId");
ALTER TABLE "customer_addresses"
  ADD CONSTRAINT "customer_addresses_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_addresses"
  ADD CONSTRAINT "customer_addresses_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "loyalty_accounts" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "balance" INTEGER NOT NULL DEFAULT 0,
  "lifetimeEarned" INTEGER NOT NULL DEFAULT 0,
  "lifetimeRedeemed" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "loyalty_accounts_customerId_key" ON "loyalty_accounts"("customerId");
CREATE INDEX "loyalty_accounts_shopId_idx" ON "loyalty_accounts"("shopId");
ALTER TABLE "loyalty_accounts"
  ADD CONSTRAINT "loyalty_accounts_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_accounts"
  ADD CONSTRAINT "loyalty_accounts_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "loyalty_transactions" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "type" "LoyaltyTransactionType" NOT NULL,
  "points" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "referenceKey" TEXT,
  "orderId" TEXT,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "loyalty_transactions_accountId_referenceKey_key"
  ON "loyalty_transactions"("accountId", "referenceKey");
CREATE INDEX "loyalty_transactions_shopId_createdAt_idx"
  ON "loyalty_transactions"("shopId", "createdAt");
CREATE INDEX "loyalty_transactions_customerId_createdAt_idx"
  ON "loyalty_transactions"("customerId", "createdAt");
ALTER TABLE "loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "referrals" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "refereeId" TEXT NOT NULL,
  "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
  "rewardPoints" INTEGER NOT NULL DEFAULT 100,
  "qualifiedAt" TIMESTAMP(3),
  "rewardedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "referrals_refereeId_key" ON "referrals"("refereeId");
CREATE INDEX "referrals_shopId_status_idx" ON "referrals"("shopId", "status");
CREATE INDEX "referrals_referrerId_idx" ON "referrals"("referrerId");
ALTER TABLE "referrals"
  ADD CONSTRAINT "referrals_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "referrals"
  ADD CONSTRAINT "referrals_referrerId_fkey"
  FOREIGN KEY ("referrerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "referrals"
  ADD CONSTRAINT "referrals_refereeId_fkey"
  FOREIGN KEY ("refereeId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "customer_deletion_requests" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "status" "DeletionRequestStatus" NOT NULL DEFAULT 'PENDING',
  "reason" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "note" TEXT,
  CONSTRAINT "customer_deletion_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customer_deletion_requests_shopId_status_idx"
  ON "customer_deletion_requests"("shopId", "status");
CREATE INDEX "customer_deletion_requests_customerId_idx"
  ON "customer_deletion_requests"("customerId");
ALTER TABLE "customer_deletion_requests"
  ADD CONSTRAINT "customer_deletion_requests_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_deletion_requests"
  ADD CONSTRAINT "customer_deletion_requests_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
