-- Dòng đơn lưu tên món và đơn vị lúc lưu; dòng cũ lấy theo món hiện tại.
ALTER TABLE "OrderItem" ADD COLUMN "productName" TEXT, ADD COLUMN "unit" TEXT;

UPDATE "OrderItem" i SET "productName" = p."name", "unit" = p."unit"
FROM "Product" p WHERE p."id" = i."productId";

ALTER TABLE "OrderItem" ALTER COLUMN "productName" SET NOT NULL, ALTER COLUMN "unit" SET NOT NULL;
