-- Mã đơn PTN-YYMMDD-NNNN + bộ đếm theo ngày giao.
ALTER TABLE "Order" ADD COLUMN "code" TEXT;

CREATE TABLE "OrderCodeCounter" (
    "date" DATE NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "OrderCodeCounter_pkey" PRIMARY KEY ("date")
);

-- Backfill: mỗi ngày giao đánh số theo id tăng dần, tính cả đơn huỷ và đơn đã xoá mềm.
WITH n AS (
  SELECT "id", "date", ROW_NUMBER() OVER (PARTITION BY "date" ORDER BY "id") AS seq FROM "Order"
)
UPDATE "Order" o
SET "code" = 'PTN-' || to_char(n."date", 'YYMMDD') || '-' || lpad(n.seq::text, GREATEST(4, length(n.seq::text)), '0')
FROM n
WHERE o."id" = n."id";

INSERT INTO "OrderCodeCounter" ("date", "last")
SELECT "date", COUNT(*) FROM "Order" GROUP BY "date";

ALTER TABLE "Order" ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX "Order_code_key" ON "Order"("code");
