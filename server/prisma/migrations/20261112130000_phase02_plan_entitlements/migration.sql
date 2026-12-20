-- Phase 02: plan entitlements, storage accounting and catalogue feature keys

ALTER TABLE "custom_cake_images"
  ADD COLUMN "sizeBytes" INTEGER NOT NULL DEFAULT 0;

-- Fill new entitlement keys on the seeded plans only when absent, so a plan
-- edited from the platform console is never overwritten by a migration.
UPDATE "plans"
  SET "features" = "features" || '{"inventory":false,"loyalty":false,"advanced_reports":false,"custom_domain":false}'::jsonb
  WHERE "code" = 'starter' AND NOT ("features" ? 'inventory');

UPDATE "plans"
  SET "features" = "features" || '{"inventory":true,"loyalty":true,"advanced_reports":false,"custom_domain":false}'::jsonb
  WHERE "code" = 'growth' AND NOT ("features" ? 'inventory');

UPDATE "plans"
  SET "features" = "features" || '{"inventory":true,"loyalty":true,"advanced_reports":true,"custom_domain":true}'::jsonb
  WHERE "code" = 'atelier' AND NOT ("features" ? 'inventory');

UPDATE "plans"
  SET "limits" = "limits" || '{"storage_mb":250}'::jsonb
  WHERE "code" = 'starter' AND NOT ("limits" ? 'storage_mb');

UPDATE "plans"
  SET "limits" = "limits" || '{"storage_mb":1000}'::jsonb
  WHERE "code" = 'growth' AND NOT ("limits" ? 'storage_mb');

UPDATE "plans"
  SET "limits" = "limits" || '{"storage_mb":5000}'::jsonb
  WHERE "code" = 'atelier' AND NOT ("limits" ? 'storage_mb');
