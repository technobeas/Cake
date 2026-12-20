-- Phase 22: admin customer management

ALTER TABLE "customer_profiles"
  ADD COLUMN "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "birthdayConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "pushConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "internalNotes" TEXT;

-- Snapshot the latest consent per optional type into the profile so the admin
-- list can filter and sort without replaying the append-only history.
UPDATE "customer_profiles" p
SET "marketingConsent" = COALESCE(
  (
    SELECT c."granted"
    FROM "customer_consents" c
    WHERE c."customerId" = p."id" AND c."type" = 'MARKETING'
    ORDER BY c."createdAt" DESC
    LIMIT 1
  ),
  false
);

UPDATE "customer_profiles" p
SET "birthdayConsent" = COALESCE(
  (
    SELECT c."granted"
    FROM "customer_consents" c
    WHERE c."customerId" = p."id" AND c."type" = 'BIRTHDAY'
    ORDER BY c."createdAt" DESC
    LIMIT 1
  ),
  false
);

UPDATE "customer_profiles" p
SET "pushConsent" = COALESCE(
  (
    SELECT c."granted"
    FROM "customer_consents" c
    WHERE c."customerId" = p."id" AND c."type" = 'PUSH'
    ORDER BY c."createdAt" DESC
    LIMIT 1
  ),
  false
);

CREATE INDEX "customer_profiles_shopId_createdAt_idx"
  ON "customer_profiles"("shopId", "createdAt");
CREATE INDEX "customer_profiles_shopId_marketingConsent_idx"
  ON "customer_profiles"("shopId", "marketingConsent");
CREATE INDEX "customer_profiles_shopId_birthdayConsent_idx"
  ON "customer_profiles"("shopId", "birthdayConsent");
