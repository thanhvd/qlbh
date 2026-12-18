import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Product, Price } from '@prisma/client';
import { BulkPriceInput, lineTotals, PriceTier, ProductDetail, ProductView, resolvePrice, todayVN, validatePrice } from '@qlbh/shared';
import { AuditService } from '../common/audit.service';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';

export interface PriceInput {
  tier?: PriceTier;
  effectiveFrom?: string;
  price: number;
  profit?: number;
  cost?: number;
}

export interface SubUnitInput {
  subUnit?: string | null;
  subUnitFactor?: number | null;
}

/** Tên và hệ số đơn vị phụ đi cùng nhau; hệ số > 0 (sau khi làm tròn 3 chữ số như cột DB). */
function subUnitData(subUnit: string | null | undefined, factor: number | null | undefined) {
  const name = subUnit?.trim() || null;
  if (!name !== (factor == null)) throw new BadRequestException('Đơn vị phụ cần có tên và hệ số quy đổi');
  if (factor != null && !(Math.round(factor * 1000) > 0)) throw new BadRequestException('Hệ số quy đổi phải > 0');
  return { subUnit: name, subUnitFactor: name ? factor! : null };
}

/** Bản ghi chưa xoá mềm (món, mức giá, khách). */
export const LIVE = { deletedAt: null };

const priceRow = (p: Price) => ({
  productId: p.productId,
  tier: p.tier as PriceTier,
  effectiveFrom: isoDate(p.effectiveFrom)!,
  price: p.price,
  profit: p.profit,
});

@Injectable()
export class CatalogService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsGateway,
  ) {}

  /** Danh sách món kèm giá hiệu lực tại `date`. */
  async list(date = todayVN(), includeInactive = false): Promise<ProductView[]> {
    const products = await this.prisma.product.findMany({
      where: { deletedAt: null, ...(includeInactive ? {} : { active: true }) },
      include: { prices: { where: LIVE }, recipe: { select: { id: true } } },
      orderBy: [{ sortOrder: 'asc' }, { group: 'asc' }, { name: 'asc' }],
    });
    return products.map((p) => ({ ...this.view(p, p.prices, date), hasRecipe: !!p.recipe }));
  }

  async detail(id: number): Promise<ProductDetail> {
    const p = await this.prisma.product.findFirst({
      where: { id, ...LIVE },
      include: { prices: { where: LIVE, orderBy: [{ tier: 'asc' }, { effectiveFrom: 'desc' }] } },
    });
    if (!p) throw new NotFoundException('Không tìm thấy món');
    return {
      ...this.view(p, p.prices, todayVN()),
      prices: p.prices.map((x) => ({
        id: x.id,
        tier: x.tier as PriceTier,
        effectiveFrom: isoDate(x.effectiveFrom)!,
        price: x.price,
        profit: x.profit,
        createdAt: x.createdAt.toISOString(),
      })),
    };
  }

  private view(p: Product, prices: Price[], date: string): ProductView {
    const rows = prices.map(priceRow);
    const r = resolvePrice(rows, p.id, date, 'retail');
    const w = rows.some((x) => x.tier === 'wholesale') ? resolvePrice(rows, p.id, date, 'wholesale') : null;
    return {
      id: p.id,
      name: p.name,
      group: p.group,
      unit: p.unit,
      allowDecimal: p.allowDecimal,
      active: p.active,
      note: p.note,
      sortOrder: p.sortOrder,
      subUnit: p.subUnit,
      subUnitFactor: p.subUnitFactor == null ? null : Number(p.subUnitFactor),
      shelfLifeDays: p.shelfLifeDays,
      price: r?.price ?? null,
      profit: r?.profit ?? null,
      profitPct: r && r.price ? Math.round((r.profit / r.price) * 1000) / 10 : null,
      wholesalePrice: w?.price ?? null,
      wholesaleProfit: w?.profit ?? null,
    };
  }

  /** Nhập lãi hoặc giá vốn, tự tính cái còn lại. */
  private normalizePrice(input: PriceInput) {
    const profit = input.profit ?? (input.cost != null ? input.price - input.cost : undefined);
    if (profit == null) throw new BadRequestException('Cần nhập lãi hoặc giá vốn');
    const { errors } = validatePrice(input.price, profit);
    if (errors.length) throw new BadRequestException(errors.join('; '));
    return { tier: input.tier ?? 'retail', effectiveFrom: input.effectiveFrom ?? todayVN(), price: input.price, profit };
  }

  async create(
    data: { name: string; group?: string; unit?: string; allowDecimal?: boolean; note?: string } & SubUnitInput & PriceInput,
    userId: number,
  ) {
    const price = this.normalizePrice(data);
    const sub = subUnitData(data.subUnit, data.subUnitFactor);
    const dup = await this.prisma.product.findFirst({ where: { ...LIVE, name: { equals: data.name.trim(), mode: 'insensitive' } } });
    if (dup) throw new BadRequestException(`Đã có món "${dup.name}"`);
    const p = await this.prisma.product.create({
      data: {
        name: data.name.trim(),
        group: data.group ?? '',
        unit: data.unit ?? 'phần',
        allowDecimal: data.allowDecimal ?? false,
        note: data.note,
        ...sub,
        prices: { create: { ...price, effectiveFrom: toDate(price.effectiveFrom), createdById: userId } },
      },
    });
    await this.audit.log(userId, 'product', p.id, 'create', null, data);
    this.events.emit('catalog');
    return this.detail(p.id);
  }

  async update(
    id: number,
    data: Partial<Pick<Product, 'name' | 'group' | 'unit' | 'allowDecimal' | 'active' | 'note' | 'sortOrder' | 'shelfLifeDays'>> & SubUnitInput,
    userId: number,
  ) {
    const before = await this.prisma.product.findFirst({ where: { id, ...LIVE } });
    if (!before) throw new NotFoundException('Không tìm thấy món');
    const { subUnit, subUnitFactor, ...rest } = data;
    // Chỉ đổi đơn vị phụ khi có gửi; kiểm tra trên giá trị sau khi gộp với món hiện tại.
    const sub =
      subUnit !== undefined || subUnitFactor !== undefined
        ? subUnitData(
            subUnit !== undefined ? subUnit : before.subUnit,
            subUnitFactor !== undefined ? subUnitFactor : before.subUnitFactor == null ? null : Number(before.subUnitFactor),
          )
        : {};
    const after = await this.prisma.product.update({ where: { id }, data: { ...rest, ...sub } });
    await this.audit.log(userId, 'product', id, 'update', before, after);
    this.events.emit('catalog');
    return this.detail(id);
  }

  /** Số dòng đơn sẽ bị đổi nếu áp giá mới từ `from` (đến mức giá kế tiếp). */
  async repriceImpact(productId: number, tier: PriceTier, from: string) {
    const ids = await this.affectedItems(productId, tier, from);
    return { lines: ids.length };
  }

  private async affectedItems(productId: number, tier: PriceTier, from: string, db: Prisma.TransactionClient = this.prisma) {
    const next = await db.price.findFirst({
      where: { productId, tier, ...LIVE, effectiveFrom: { gt: toDate(from) } },
      orderBy: { effectiveFrom: 'asc' },
    });
    // Giá Lẻ áp cho khách không phải Sỉ, và cho khách Sỉ ở những ngày trước giá Sỉ đầu tiên (resolvePrice rơi về giá Lẻ).
    const firstWholesale =
      tier === 'retail'
        ? await db.price.findFirst({ where: { productId, tier: 'wholesale', ...LIVE }, orderBy: { effectiveFrom: 'asc' } })
        : null;
    const who: Prisma.OrderWhereInput =
      tier === 'wholesale'
        ? { customer: { priceTier: 'wholesale' } }
        : firstWholesale
          ? { OR: [{ customer: { priceTier: { not: 'wholesale' } } }, { date: { lt: firstWholesale.effectiveFrom } }] }
          : {};
    const items = await db.orderItem.findMany({
      where: {
        productId,
        order: {
          deletedAt: null,
          date: { gte: toDate(from), ...(next ? { lt: next.effectiveFrom } : {}) },
          ...who,
        },
      },
      select: { id: true },
    });
    return items.map((i) => i.id);
  }

  async addPrice(productId: number, input: PriceInput & { repriceOrders?: boolean }, userId: number) {
    const price = this.normalizePrice(input);
    if (!(await this.prisma.product.findFirst({ where: { id: productId, ...LIVE } }))) throw new NotFoundException('Không tìm thấy món');
    await this.prisma.$transaction((tx) => this.savePrice(tx, productId, price, !!input.repriceOrders, false, userId));
    this.events.emit('catalog');
    if (input.repriceOrders) this.events.emit('orders');
    return this.detail(productId);
  }

  /** Tạo một mức giá (+ cập nhật lại đơn nếu chọn). Trùng ngày: `replace` thì xoá mềm mức cũ, không thì báo lỗi. */
  private async savePrice(
    tx: Prisma.TransactionClient,
    productId: number,
    price: ReturnType<CatalogService['normalizePrice']>,
    repriceOrders: boolean,
    replace: boolean,
    userId: number,
  ) {
    const effectiveFrom = toDate(price.effectiveFrom);
    const exists = await tx.price.findFirst({ where: { productId, tier: price.tier, effectiveFrom, ...LIVE } });
    if (exists && !replace) throw new BadRequestException('Đã có mức giá cùng món, cùng loại, cùng ngày áp dụng');
    if (exists) {
      await tx.price.update({ where: { id: exists.id }, data: { deletedAt: new Date() } });
      await this.audit.log(userId, 'price', exists.id, 'delete', exists, null, tx);
    }
    const created = await tx.price.create({ data: { productId, ...price, effectiveFrom, createdById: userId } });
    await this.audit.log(userId, 'price', created.id, 'create', null, created, tx);
    if (repriceOrders) {
      const ids = await this.affectedItems(productId, price.tier, price.effectiveFrom, tx);
      await this.repriceItems(tx, ids, price.price, price.profit, userId);
    }
  }

  /** Kiểm tra lô giá; lỗi nêu tên món. */
  private async bulkRows(input: BulkPriceInput) {
    if (!input.items.length) throw new BadRequestException('Chưa nhập giá món nào');
    const products = await this.prisma.product.findMany({ where: { id: { in: input.items.map((i) => i.productId) }, ...LIVE } });
    const seen = new Set<number>();
    return input.items.map((it) => {
      const p = products.find((x) => x.id === it.productId);
      if (!p) throw new NotFoundException(`Không tìm thấy món #${it.productId}`);
      if (seen.has(p.id)) throw new BadRequestException(`${p.name}: nhập hai lần trong lô`);
      seen.add(p.id);
      try {
        return { productId: p.id, price: this.normalizePrice({ ...it, tier: input.tier, effectiveFrom: input.effectiveFrom }) };
      } catch (e) {
        throw new BadRequestException(`${p.name}: ${(e as Error).message}`);
      }
    });
  }

  /** Tổng số dòng đơn sẽ bị đổi nếu cập nhật lại đơn theo cả lô. */
  async bulkImpact(input: BulkPriceInput) {
    let lines = 0;
    for (const r of await this.bulkRows(input)) lines += (await this.affectedItems(r.productId, r.price.tier, r.price.effectiveFrom)).length;
    return { lines };
  }

  /** Lưu cả lô trong một transaction: một dòng lỗi thì không lưu dòng nào. */
  async bulkPrices(input: BulkPriceInput, userId: number) {
    const rows = await this.bulkRows(input);
    const reprice = !!input.repriceOrders;
    await this.prisma.$transaction(
      async (tx) => {
        for (const r of rows) await this.savePrice(tx, r.productId, r.price, reprice, true, userId);
      },
      { timeout: 30_000 },
    );
    this.events.emit('catalog');
    if (reprice) this.events.emit('orders');
    return { saved: rows.length };
  }

  private async repriceItems(tx: Prisma.TransactionClient, itemIds: number[], unitPrice: number, unitProfit: number, userId: number) {
    const items = await tx.orderItem.findMany({ where: { id: { in: itemIds } } });
    const orderIds = new Set<number>();
    for (const it of items) {
      const t = lineTotals({ qty: Number(it.qty), unitPrice, unitProfit });
      await tx.orderItem.update({ where: { id: it.id }, data: { unitPrice, unitProfit, amount: t.amount, profit: t.profit } });
      orderIds.add(it.orderId);
    }
    for (const id of orderIds) await recomputeOrderTotals(tx, id);
    const before = items.map(({ id, orderId, unitPrice, unitProfit }) => ({ id, orderId, unitPrice, unitProfit }));
    if (items.length) await this.audit.log(userId, 'orderItem', itemIds.join(','), 'reprice', before, { unitPrice, unitProfit }, tx);
  }

  async deletePrice(priceId: number, userId: number) {
    const p = await this.prisma.price.findFirst({ where: { id: priceId, ...LIVE } });
    if (!p) throw new NotFoundException('Không tìm thấy mức giá');
    // Xoá mềm: giữ bản ghi để tra lại theo nhật ký.
    await this.prisma.$transaction(async (tx) => {
      await tx.price.update({ where: { id: priceId }, data: { deletedAt: new Date() } });
      await this.audit.log(userId, 'price', priceId, 'delete', p, null, tx);
    });
    this.events.emit('catalog');
    return this.detail(p.productId);
  }

  /** Ghép món: mọi dòng đơn và giá chuyển sang món giữ lại; món bị ghép (và giá trùng ngày của nó) bị xoá mềm. */
  async merge(keepId: number, mergeId: number, userId: number) {
    if (keepId === mergeId) throw new BadRequestException('Chọn hai món khác nhau');
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const merged = await tx.product.findFirst({ where: { id: mergeId, ...LIVE }, include: { prices: { where: LIVE } } });
      if (!merged || !(await tx.product.findFirst({ where: { id: keepId, ...LIVE } }))) throw new NotFoundException('Không tìm thấy món');
      const orderItemIds = (await tx.orderItem.findMany({ where: { productId: mergeId }, select: { id: true }, orderBy: { id: 'asc' } })).map((i) => i.id);
      await tx.orderItem.updateMany({ where: { productId: mergeId }, data: { productId: keepId } });
      for (const pr of merged.prices) {
        const clash = await tx.price.findFirst({ where: { productId: keepId, tier: pr.tier, effectiveFrom: pr.effectiveFrom, ...LIVE } });
        // Trùng ngày: giá của món giữ lại thắng; giá của món bị ghép xoá mềm và ở lại với món đó.
        await tx.price.update({ where: { id: pr.id }, data: clash ? { deletedAt: now } : { productId: keepId } });
      }
      await tx.prepCheck.deleteMany({ where: { productId: mergeId } });
      // Công thức: chuyển sang món giữ lại nếu món đó chưa có, ngược lại bỏ công thức của món bị ghép.
      if (await tx.recipe.findUnique({ where: { productId: keepId } })) await tx.recipe.deleteMany({ where: { productId: mergeId } });
      else await tx.recipe.updateMany({ where: { productId: mergeId }, data: { productId: keepId } });
      // Phiếu kho (kể cả đã xoá mềm) đi theo món giữ lại.
      await tx.stockEntry.updateMany({ where: { productId: mergeId }, data: { productId: keepId } });
      await tx.product.update({ where: { id: mergeId }, data: { deletedAt: now } });
      await this.audit.log(userId, 'product', mergeId, 'merge', merged, { keepId, orderItemIds }, tx);
    });
    this.events.emit('catalog');
    this.events.emit('orders');
    this.events.emit('inventory');
    return this.detail(keepId);
  }
}

/** Tính lại total/profit của đơn từ các dòng. */
export async function recomputeOrderTotals(tx: Prisma.TransactionClient, orderId: number) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const total = o.items.reduce((s, i) => s + i.amount, 0) + o.adjustment;
  const profit = o.items.reduce((s, i) => s + i.profit, 0) + o.adjustment;
  // Tăng version để bản sửa đơn đang mở (đọc giá cũ) bị báo xung đột thay vì ghi đè giá mới.
  await tx.order.update({ where: { id: orderId }, data: { total, profit, version: { increment: 1 } } });
}
