ALTER TABLE "products" ADD COLUMN "preparationHours" INTEGER;

UPDATE "products"
SET "preparationHours" = "preparationDays" * 24
WHERE "preparationHours" IS NULL;
