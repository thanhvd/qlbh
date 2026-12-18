-- AlterTable
ALTER TABLE "public"."Ingredient" ADD COLUMN     "shelfLifeDays" INTEGER;

-- AlterTable
ALTER TABLE "public"."Product" ADD COLUMN     "shelfLifeDays" INTEGER;

-- CreateTable
CREATE TABLE "public"."StockEntry" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "productId" INTEGER,
    "ingredientId" INTEGER,
    "lotId" INTEGER,
    "qty" DECIMAL(10,3) NOT NULL,
    "mfgDate" DATE,
    "expDate" DATE,
    "unitCost" INTEGER,
    "reason" TEXT,
    "note" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "StockEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."StockUsage" (
    "id" SERIAL NOT NULL,
    "entryId" INTEGER NOT NULL,
    "ingredientId" INTEGER NOT NULL,
    "qty" DECIMAL(10,3) NOT NULL,

    CONSTRAINT "StockUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockEntry_productId_idx" ON "public"."StockEntry"("productId");

-- CreateIndex
CREATE INDEX "StockEntry_ingredientId_idx" ON "public"."StockEntry"("ingredientId");

-- CreateIndex
CREATE INDEX "StockEntry_lotId_idx" ON "public"."StockEntry"("lotId");

-- CreateIndex
CREATE INDEX "StockUsage_entryId_idx" ON "public"."StockUsage"("entryId");

-- AddForeignKey
ALTER TABLE "public"."StockEntry" ADD CONSTRAINT "StockEntry_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StockEntry" ADD CONSTRAINT "StockEntry_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "public"."Ingredient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StockEntry" ADD CONSTRAINT "StockEntry_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "public"."StockEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StockUsage" ADD CONSTRAINT "StockUsage_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "public"."StockEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StockUsage" ADD CONSTRAINT "StockUsage_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "public"."Ingredient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phiếu kho thuộc đúng một món HOẶC một nguyên liệu.
ALTER TABLE "public"."StockEntry" ADD CONSTRAINT "StockEntry_one_item" CHECK (("productId" IS NULL) <> ("ingredientId" IS NULL));
