-- CreateTable
CREATE TABLE "public"."Ingredient" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'raw',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."IngredientPrice" (
    "id" SERIAL NOT NULL,
    "ingredientId" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "unitCost" INTEGER NOT NULL,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "IngredientPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Recipe" (
    "id" SERIAL NOT NULL,
    "productId" INTEGER,
    "ingredientId" INTEGER,
    "yieldQty" DECIMAL(10,3) NOT NULL,
    "prepNote" TEXT,
    "processNote" TEXT,
    "cookNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RecipeLine" (
    "id" SERIAL NOT NULL,
    "recipeId" INTEGER NOT NULL,
    "ingredientId" INTEGER NOT NULL,
    "qty" DECIMAL(10,3) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RecipeLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Recipe_productId_key" ON "public"."Recipe"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "Recipe_ingredientId_key" ON "public"."Recipe"("ingredientId");

-- CreateIndex
CREATE INDEX "RecipeLine_ingredientId_idx" ON "public"."RecipeLine"("ingredientId");

-- AddForeignKey
ALTER TABLE "public"."IngredientPrice" ADD CONSTRAINT "IngredientPrice_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "public"."Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Recipe" ADD CONSTRAINT "Recipe_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Recipe" ADD CONSTRAINT "Recipe_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "public"."Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RecipeLine" ADD CONSTRAINT "RecipeLine_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "public"."Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RecipeLine" ADD CONSTRAINT "RecipeLine_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "public"."Ingredient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Công thức thuộc đúng một món HOẶC một bán thành phẩm.
ALTER TABLE "public"."Recipe" ADD CONSTRAINT "Recipe_one_owner" CHECK (("productId" IS NULL) <> ("ingredientId" IS NULL));

-- Duy nhất (nguyên liệu, ngày áp dụng) chỉ với mức giá chưa xoá (Prisma không mô tả được chỉ mục một phần).
CREATE UNIQUE INDEX "IngredientPrice_active_unique" ON "public"."IngredientPrice"("ingredientId", "effectiveFrom") WHERE "deletedAt" IS NULL;
