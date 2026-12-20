-- AlterTable
ALTER TABLE "password_reset_tokens" ADD COLUMN     "requestedIp" TEXT,
ADD COLUMN     "shopId" TEXT;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;
