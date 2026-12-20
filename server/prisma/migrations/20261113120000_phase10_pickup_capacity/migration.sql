-- Unpaid orders hold a slot for a limited window, and a day can carry a total
-- capacity ceiling across all pickup windows.
ALTER TABLE "shops"
  ADD COLUMN "pickupHoldMinutes" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "pickupDailyCapacity" INTEGER;

-- Per-date capacity / availability overrides for a recurring pickup window.
CREATE TABLE "pickup_slot_overrides" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "windowId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "capacity" INTEGER,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "pickup_slot_overrides_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pickup_slot_overrides_shopId_date_windowId_key"
  ON "pickup_slot_overrides"("shopId", "date", "windowId");
CREATE INDEX "pickup_slot_overrides_shopId_date_idx"
  ON "pickup_slot_overrides"("shopId", "date");

ALTER TABLE "pickup_slot_overrides"
  ADD CONSTRAINT "pickup_slot_overrides_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pickup_slot_overrides"
  ADD CONSTRAINT "pickup_slot_overrides_windowId_fkey"
  FOREIGN KEY ("windowId") REFERENCES "pickup_windows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
