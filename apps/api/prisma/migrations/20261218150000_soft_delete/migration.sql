-- Xoá mềm cho mức giá, món (bị ghép), khách (bị gộp).
ALTER TABLE "public"."Price" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "public"."Product" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "public"."Customer" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Duy nhất (món, loại, ngày áp dụng) chỉ với mức giá chưa xoá. Prisma không mô tả được chỉ mục một phần nên viết tay.
DROP INDEX "public"."Price_productId_tier_effectiveFrom_key";
CREATE UNIQUE INDEX "Price_active_unique" ON "public"."Price"("productId", "tier", "effectiveFrom") WHERE "deletedAt" IS NULL;
