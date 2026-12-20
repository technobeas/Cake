-- Link customer users to their Firebase Google identity.
ALTER TABLE "users" ADD COLUMN "firebaseUid" TEXT;

CREATE UNIQUE INDEX "users_firebaseUid_key" ON "users"("firebaseUid");

-- Google accounts do not provide a phone number on sign-up.
ALTER TABLE "customer_profiles" ALTER COLUMN "phone" DROP NOT NULL;
