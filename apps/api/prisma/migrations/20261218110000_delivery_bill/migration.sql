-- AlterTable
ALTER TABLE "Shipper" ADD COLUMN "shortLabel" TEXT;

-- CreateTable
CREATE TABLE "BillPrint" (
    "orderId" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "printedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillPrint_pkey" PRIMARY KEY ("orderId")
);

-- AddForeignKey
ALTER TABLE "BillPrint" ADD CONSTRAINT "BillPrint_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
