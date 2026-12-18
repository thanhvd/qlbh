-- AlterTable
ALTER TABLE "DispatchPlan" ADD COLUMN     "overrides" JSONB;

-- AlterTable
ALTER TABLE "DispatchStop" ADD COLUMN     "autoLabel" TEXT;

-- CreateTable
CREATE TABLE "DispatchSnapshot" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER,
    "stops" JSONB NOT NULL,

    CONSTRAINT "DispatchSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DispatchSnapshot_date_idx" ON "DispatchSnapshot"("date");
