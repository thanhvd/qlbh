-- version của đơn sau lần nhập sheet gần nhất: version khác giá trị này = đơn đã sửa trong app → nhập lại không ghi đè.
ALTER TABLE "public"."Order" ADD COLUMN "importedVersion" INTEGER;

-- Đơn đã nhập trước đây: coi trạng thái hiện tại là bản nhập gần nhất (không biết được đã sửa trong app hay chưa).
UPDATE "public"."Order" SET "importedVersion" = "version" WHERE "importKey" IS NOT NULL;
