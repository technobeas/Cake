-- Browser push subscriptions can now belong to an admin user instead of a customer.
ALTER TABLE "push_subscriptions" ALTER COLUMN "customerId" DROP NOT NULL;
ALTER TABLE "push_subscriptions" ADD COLUMN "userId" TEXT;

CREATE INDEX "push_subscriptions_shopId_userId_idx"
  ON "push_subscriptions"("shopId", "userId");

ALTER TABLE "push_subscriptions"
  ADD CONSTRAINT "push_subscriptions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;