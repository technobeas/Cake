-- Existing bakeries already offered both pickup and delivery before checkout mode existed.
UPDATE "shops" SET "checkoutMode" = 'BOTH';
