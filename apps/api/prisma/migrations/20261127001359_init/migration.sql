-- CreateTable
CREATE TABLE "public"."User" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "roles" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Session" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Product" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL DEFAULT '',
    "unit" TEXT NOT NULL DEFAULT 'phần',
    "allowDecimal" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Price" (
    "id" SERIAL NOT NULL,
    "productId" INTEGER NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'retail',
    "effectiveFrom" DATE NOT NULL,
    "price" INTEGER NOT NULL,
    "profit" INTEGER NOT NULL,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Price_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Customer" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "aliases" TEXT[],
    "phone" TEXT,
    "type" TEXT NOT NULL DEFAULT 'resident',
    "locationCode" TEXT,
    "room" TEXT,
    "priceTier" TEXT NOT NULL DEFAULT 'retail',
    "defaultSlot" INTEGER,
    "pickup" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Location" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "minutes" INTEGER NOT NULL,
    "far" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "public"."DeliverySlot" (
    "minutes" INTEGER NOT NULL,
    "evening" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "DeliverySlot_pkey" PRIMARY KEY ("minutes")
);

-- CreateTable
CREATE TABLE "public"."Order" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "slotMinutes" INTEGER,
    "customerId" INTEGER NOT NULL,
    "locationCode" TEXT,
    "room" TEXT,
    "note" TEXT,
    "adjustment" INTEGER NOT NULL DEFAULT 0,
    "adjustmentReason" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "profit" INTEGER NOT NULL DEFAULT 0,
    "deliveryStatus" TEXT NOT NULL DEFAULT 'pending',
    "deliveredAt" TIMESTAMP(3),
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "paidAt" DATE,
    "paymentMethod" TEXT,
    "paidVia" TEXT,
    "reminderCount" INTEGER NOT NULL DEFAULT 0,
    "lastRemindedAt" DATE,
    "debtNote" TEXT,
    "pickup" BOOLEAN NOT NULL DEFAULT false,
    "importKey" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."OrderItem" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "qty" DECIMAL(10,3) NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "unitProfit" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "profit" INTEGER NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DebtReminder" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER,
    "channel" TEXT,
    "content" TEXT,

    CONSTRAINT "DebtReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Shipper" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER,
    "name" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "acceptBefore" INTEGER,
    "acceptFrom" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "color" TEXT NOT NULL DEFAULT '#1976d2',

    CONSTRAINT "Shipper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ShipperAvailability" (
    "shipperId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "off" BOOLEAN NOT NULL DEFAULT true,
    "acceptBefore" INTEGER,
    "acceptFrom" INTEGER,

    CONSTRAINT "ShipperAvailability_pkey" PRIMARY KEY ("shipperId","date")
);

-- CreateTable
CREATE TABLE "public"."DispatchPlan" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "settings" JSONB NOT NULL,
    "trips" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "createdById" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DispatchPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DispatchStop" (
    "id" SERIAL NOT NULL,
    "planId" INTEGER NOT NULL,
    "orderId" INTEGER NOT NULL,
    "shipperId" INTEGER,
    "autoShipperId" INTEGER,
    "trip" INTEGER NOT NULL,
    "shipperTrip" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "pinnedSeq" INTEGER,
    "minutes" INTEGER NOT NULL,
    "cumulative" INTEGER NOT NULL,
    "eta" INTEGER,
    "returnAfter" BOOLEAN NOT NULL,
    "overCap" BOOLEAN NOT NULL,
    "manual" BOOLEAN NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "DispatchStop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PrepCheck" (
    "date" DATE NOT NULL,
    "productId" INTEGER NOT NULL,

    CONSTRAINT "PrepCheck_pkey" PRIMARY KEY ("date","productId")
);

-- CreateTable
CREATE TABLE "public"."Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "public"."ClosedDay" (
    "date" DATE NOT NULL,
    "closedById" INTEGER,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClosedDay_pkey" PRIMARY KEY ("date")
);

-- CreateTable
CREATE TABLE "public"."AuditLog" (
    "id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "public"."User"("phone");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "public"."Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Price_productId_tier_effectiveFrom_key" ON "public"."Price"("productId", "tier", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "Order_importKey_key" ON "public"."Order"("importKey");

-- CreateIndex
CREATE INDEX "Order_date_idx" ON "public"."Order"("date");

-- CreateIndex
CREATE INDEX "Order_customerId_idx" ON "public"."Order"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "Shipper_userId_key" ON "public"."Shipper"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DispatchPlan_date_key" ON "public"."DispatchPlan"("date");

-- CreateIndex
CREATE INDEX "DispatchStop_planId_idx" ON "public"."DispatchStop"("planId");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "public"."AuditLog"("entity", "entityId");

-- AddForeignKey
ALTER TABLE "public"."Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Price" ADD CONSTRAINT "Price_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "public"."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DebtReminder" ADD CONSTRAINT "DebtReminder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Shipper" ADD CONSTRAINT "Shipper_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ShipperAvailability" ADD CONSTRAINT "ShipperAvailability_shipperId_fkey" FOREIGN KEY ("shipperId") REFERENCES "public"."Shipper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DispatchStop" ADD CONSTRAINT "DispatchStop_planId_fkey" FOREIGN KEY ("planId") REFERENCES "public"."DispatchPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DispatchStop" ADD CONSTRAINT "DispatchStop_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PrepCheck" ADD CONSTRAINT "PrepCheck_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
