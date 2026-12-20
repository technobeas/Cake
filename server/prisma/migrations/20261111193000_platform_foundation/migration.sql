-- Phase 01: platform roles, shop domains and domain verification

CREATE TYPE "PlatformRole" AS ENUM ('OWNER', 'ADMIN', 'SUPPORT');

ALTER TABLE "users"
  ADD COLUMN "platformRole" "PlatformRole";

UPDATE "users"
  SET "platformRole" = 'OWNER'
  WHERE "isPlatformAdmin" = true;

ALTER TABLE "shops"
  ADD COLUMN "subdomain" TEXT,
  ADD COLUMN "customDomain" TEXT,
  ADD COLUMN "customDomainVerifiedAt" TIMESTAMP(3);

UPDATE "shops"
  SET "subdomain" = "slug"
  WHERE "subdomain" IS NULL;

CREATE UNIQUE INDEX "shops_subdomain_key" ON "shops"("subdomain");
CREATE UNIQUE INDEX "shops_customDomain_key" ON "shops"("customDomain");
