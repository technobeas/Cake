-- Keep the active order book fast while old completed orders are excluded.
CREATE INDEX "orders_shopId_status_completedAt_idx"
  ON "orders"("shopId", "status", "completedAt");
