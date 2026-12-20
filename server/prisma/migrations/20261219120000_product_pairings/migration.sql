-- Admin-selected little extras suggested in the customer bag.
CREATE TABLE "product_pairings" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "pairedProductId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_pairings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_pairings_productId_pairedProductId_key" ON "product_pairings"("productId", "pairedProductId");
CREATE INDEX "product_pairings_shopId_idx" ON "product_pairings"("shopId");
CREATE INDEX "product_pairings_pairedProductId_idx" ON "product_pairings"("pairedProductId");

ALTER TABLE "product_pairings" ADD CONSTRAINT "product_pairings_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_pairings" ADD CONSTRAINT "product_pairings_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_pairings" ADD CONSTRAINT "product_pairings_pairedProductId_fkey" FOREIGN KEY ("pairedProductId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
