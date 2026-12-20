-- Per-order pickup address. Null means the shop's studio address is used.
ALTER TABLE "orders" ADD COLUMN "pickupAddress" TEXT;