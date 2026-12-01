-- CreateEnum
CREATE TYPE "FinePaymentStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "FinePayment" (
    "id" SERIAL NOT NULL,
    "status" "FinePaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount" INTEGER NOT NULL,
    "phone" TEXT NOT NULL,
    "checkoutRequestId" TEXT,
    "merchantRequestId" TEXT,
    "mpesaReceipt" TEXT,
    "resultCode" INTEGER,
    "resultDesc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "borrowRequestId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "FinePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinePayment_checkoutRequestId_key" ON "FinePayment"("checkoutRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "FinePayment_mpesaReceipt_key" ON "FinePayment"("mpesaReceipt");

-- CreateIndex
CREATE INDEX "FinePayment_borrowRequestId_status_idx" ON "FinePayment"("borrowRequestId", "status");

-- CreateIndex
CREATE INDEX "FinePayment_userId_idx" ON "FinePayment"("userId");

-- AddForeignKey
ALTER TABLE "FinePayment" ADD CONSTRAINT "FinePayment_borrowRequestId_fkey" FOREIGN KEY ("borrowRequestId") REFERENCES "BorrowRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinePayment" ADD CONSTRAINT "FinePayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
