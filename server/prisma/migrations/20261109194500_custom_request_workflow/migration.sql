-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CustomRequestStatus" ADD VALUE 'INFO_REQUESTED';
ALTER TYPE "CustomRequestStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "custom_cake_requests" ADD COLUMN     "adminNote" TEXT,
ADD COLUMN     "orderId" TEXT;

-- CreateTable
CREATE TABLE "custom_request_events" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "status" "CustomRequestStatus" NOT NULL,
    "note" TEXT,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_request_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "custom_request_events_requestId_createdAt_idx" ON "custom_request_events"("requestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "custom_cake_requests_orderId_key" ON "custom_cake_requests"("orderId");

-- AddForeignKey
ALTER TABLE "custom_cake_requests" ADD CONSTRAINT "custom_cake_requests_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_request_events" ADD CONSTRAINT "custom_request_events_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "custom_cake_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_request_events" ADD CONSTRAINT "custom_request_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
