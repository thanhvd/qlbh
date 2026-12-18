import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StockEntry, StockUsage } from '@prisma/client';
import {
  addDays,
  availableOn,
  lotStatus,
  productKey,
  semiKey,
  simulateStock,
  StockAlertView,
  StockEntryInput,
  StockEntryView,
  StockInput,
  StockItemDetail,
  StockItemKind,
  StockItemView,
  StockLotView,
  StockReason,
  StockUsageLine,
  todayVN,
} from '@qlbh/shared';
import { AuditService } from '../common/audit.service';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';

type Db = Prisma.TransactionClient;
type EntryRow = StockEntry & { usages: StockUsage[] };
interface ItemInfo {
  key: string;
  kind: StockItemKind;
  name: string;
  unit: string;
  shelfLifeDays: number | null;
}

const LOT_KINDS = ['in', 'produce'];
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const keyOf = (e: { productId: number | null; ingredientId: number | null }) =>
  e.productId != null ? productKey(e.productId) : semiKey(e.ingredientId!);
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'vi');

function parseKey(key: string): { productId: number } | { ingredientId: number } {
  const m = /^(product|ingredient):(\d+)$/.exec(key ?? '');
  if (!m) throw new BadRequestException('Mặt hàng không hợp lệ');
  return m[1] === 'product' ? { productId: Number(m[2]) } : { ingredientId: Number(m[2]) };
}

export interface StockData {
  input: StockInput;
  entries: EntryRow[];
}

@Injectable()
export class InventoryService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsGateway,
  ) {}

  /** Nạp phiếu chưa xoá tới `until` + lượng ra (đơn, trừ khi nấu) của mặt hàng đang theo dõi. */
  // ponytail: tính lại toàn bộ lịch sử mỗi request; chậm thì thêm checkpoint theo lần kiểm kê gần nhất.
  async load(until: string, db: Db = this.prisma): Promise<StockData> {
    const entries = await db.stockEntry.findMany({
      where: { deletedAt: null, date: { lte: toDate(until) } },
      include: { usages: true },
      orderBy: { id: 'asc' },
    });
    const productIds = [...new Set(entries.filter((e) => e.productId != null).map((e) => e.productId!))];
    const sales = productIds.length
      ? await db.$queryRaw<{ productId: number; date: Date; qty: Prisma.Decimal }[]>`
          SELECT oi."productId", o."date", SUM(oi."qty") AS qty
          FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
          WHERE o."deletedAt" IS NULL AND o."deliveryStatus" <> 'cancelled'
            AND o."date" <= ${toDate(until)} AND oi."productId" = ANY(${productIds})
          GROUP BY oi."productId", o."date"`
      : [];
    const input: StockInput = { lots: [], adjusts: [], outs: [] };
    for (const e of entries) {
      const date = isoDate(e.date)!;
      if (LOT_KINDS.includes(e.kind)) {
        input.lots.push({
          id: e.id,
          key: keyOf(e),
          date,
          mfgDate: isoDate(e.mfgDate) ?? date,
          expDate: isoDate(e.expDate),
          qty: Number(e.qty),
        });
        for (const u of e.usages) input.outs.push({ key: semiKey(u.ingredientId), date, qty: Number(u.qty) });
      } else if (e.lotId != null) {
        input.adjusts.push({ lotId: e.lotId, date, kind: e.kind as 'discard' | 'count', qty: Number(e.qty) });
      }
    }
    for (const s of sales) input.outs.push({ key: productKey(s.productId), date: isoDate(s.date)!, qty: Number(s.qty) });
    return { input, entries };
  }

  /** Tên, đơn vị, loại của các mặt hàng chưa xoá trong `keys`. */
  private async items(keys: string[], db: Db = this.prisma): Promise<Map<string, ItemInfo>> {
    const pIds: number[] = [];
    const iIds: number[] = [];
    for (const k of keys) {
      const p = parseKey(k);
      if ('productId' in p) pIds.push(p.productId);
      else iIds.push(p.ingredientId);
    }
    const [products, ings] = await Promise.all([
      db.product.findMany({ where: { id: { in: pIds }, deletedAt: null } }),
      db.ingredient.findMany({ where: { id: { in: iIds }, deletedAt: null } }),
    ]);
    const out = new Map<string, ItemInfo>();
    for (const p of products)
      out.set(productKey(p.id), { key: productKey(p.id), kind: 'product', name: p.name, unit: p.unit, shelfLifeDays: p.shelfLifeDays });
    for (const i of ings)
      out.set(semiKey(i.id), { key: semiKey(i.id), kind: i.kind as 'raw' | 'semi', name: i.name, unit: i.unit, shelfLifeDays: i.shelfLifeDays });
    return out;
  }

  private summarize(data: StockData, date: string) {
    const sim = simulateStock(data.input, date);
    const lotById = new Map(data.input.lots.map((l) => [l.id, l]));
    const sums = new Map<string, Omit<StockItemView, 'key' | 'kind' | 'name' | 'unit'>>();
    for (const [key, s] of sim) {
      let qty = 0, expiredQty = 0, expiringQty = 0;
      for (const [id, v] of s.remaining) {
        qty += v;
        const st = lotStatus(lotById.get(id)!, v, date);
        if (st === 'expired') expiredQty += v;
        if (st === 'expiring') expiringQty += v;
      }
      sums.set(key, { qty: r3(qty - s.deficit), deficit: s.deficit, expiredQty: r3(expiredQty), expiringQty: r3(expiringQty) });
    }
    return { sim, sums };
  }

  async list(date = todayVN()): Promise<StockItemView[]> {
    toDate(date);
    const data = await this.load(date);
    const { sums } = this.summarize(data, date);
    const info = await this.items([...sums.keys()]);
    return [...info.values()].map(({ shelfLifeDays, ...i }) => ({ ...i, ...sums.get(i.key)! })).sort(byName);
  }

  async alerts(date = todayVN()): Promise<StockAlertView[]> {
    toDate(date);
    const data = await this.load(date);
    const { sim } = this.summarize(data, date);
    const info = await this.items([...sim.keys()]);
    const out: StockAlertView[] = [];
    for (const l of data.input.lots) {
      const item = info.get(l.key);
      const remaining = sim.get(l.key)?.remaining.get(l.id) ?? 0;
      const status = lotStatus(l, remaining, date);
      if (!item || (status !== 'expired' && status !== 'expiring')) continue;
      out.push({ lotId: l.id, key: l.key, name: item.name, unit: item.unit, expDate: l.expDate!, remaining, status });
    }
    return out.sort((a, b) => (a.expDate === b.expDate ? a.lotId - b.lotId : a.expDate < b.expDate ? -1 : 1));
  }

  async detail(key: string, date = todayVN()): Promise<StockItemDetail> {
    toDate(date);
    const item = (await this.items([key])).get(key);
    if (!item) throw new NotFoundException('Không tìm thấy mặt hàng');
    const data = await this.load(date);
    const { sim, sums } = this.summarize(data, date);
    const where = parseKey(key);
    const own = await this.prisma.stockEntry.findMany({
      where: { ...where, deletedAt: null },
      include: { usages: true },
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
    });
    const names = await this.usageNames(own);
    const lots: StockLotView[] = own
      .filter((e) => LOT_KINDS.includes(e.kind))
      .map((e) => {
        const lot = data.input.lots.find((l) => l.id === e.id);
        const remaining = lot ? (sim.get(key)?.remaining.get(e.id) ?? 0) : Number(e.qty); // lô sau ngày xem: chưa vào kho
        return {
          id: e.id,
          kind: e.kind as 'in' | 'produce',
          date: isoDate(e.date)!,
          mfgDate: isoDate(e.mfgDate) ?? isoDate(e.date)!,
          expDate: isoDate(e.expDate),
          initialQty: Number(e.qty),
          remaining,
          status: lotStatus({ expDate: isoDate(e.expDate) }, remaining, date),
          unitCost: e.unitCost,
        };
      });
    const usedRows =
      'ingredientId' in where
        ? await this.prisma.stockUsage.findMany({
            where: { ingredientId: where.ingredientId, entry: { deletedAt: null } },
            include: { entry: { include: { product: true, ingredient: true } } },
            orderBy: { entry: { date: 'desc' } },
          })
        : [];
    const { shelfLifeDays, ...view } = item;
    return {
      ...view,
      ...(sums.get(key) ?? { qty: 0, deficit: 0, expiredQty: 0, expiringQty: 0 }),
      shelfLifeDays,
      lots,
      entries: own.map((e) => this.entryView(e, names)),
      usedBy: usedRows.map((u) => ({
        entryId: u.entryId,
        date: isoDate(u.entry.date)!,
        name: u.entry.product?.name ?? u.entry.ingredient?.name ?? '',
        qty: Number(u.qty),
      })),
    };
  }

  private async usageNames(entries: EntryRow[], db: Db = this.prisma) {
    const ids = [...new Set(entries.flatMap((e) => e.usages.map((u) => u.ingredientId)))];
    const ings = ids.length ? await db.ingredient.findMany({ where: { id: { in: ids } } }) : [];
    return new Map(ings.map((i) => [i.id, i]));
  }

  private entryView(e: EntryRow, names: Map<number, { name: string; unit: string }>): StockEntryView {
    return {
      id: e.id,
      kind: e.kind as StockEntryView['kind'],
      date: isoDate(e.date)!,
      qty: Number(e.qty),
      lotId: e.lotId,
      mfgDate: isoDate(e.mfgDate),
      expDate: isoDate(e.expDate),
      unitCost: e.unitCost,
      reason: e.reason as StockReason | null,
      note: e.note,
      usages: e.usages.map((u) => ({
        ingredientId: u.ingredientId,
        name: names.get(u.ingredientId)?.name ?? `#${u.ingredientId}`,
        unit: names.get(u.ingredientId)?.unit ?? '',
        qty: Number(u.qty),
      })),
      createdAt: e.createdAt.toISOString(),
    };
  }

  // ---------- Trừ nguyên liệu khi nấu ----------

  /** Dòng trực tiếp trong công thức × qty ÷ sản lượng mẻ (một tầng: bán thành phẩm trừ từ tồn của nó). */
  async usagePreview(key: string, qty: number, db: Db = this.prisma): Promise<StockUsageLine[]> {
    const recipe = await db.recipe.findFirst({
      where: parseKey(key),
      include: { lines: { include: { ingredient: true }, orderBy: { sortOrder: 'asc' } } },
    });
    if (!recipe || !(Number(recipe.yieldQty) > 0) || !(qty > 0)) return [];
    return recipe.lines.map((l) => ({
      ingredientId: l.ingredientId,
      name: l.ingredient.name,
      unit: l.ingredient.unit,
      qty: r3((Number(l.qty) * qty) / Number(recipe.yieldQty)),
    }));
  }

  // ---------- Ghi phiếu ----------

  private async checkItem(key: string, db: Db) {
    const where = parseKey(key);
    const item =
      'productId' in where
        ? await db.product.findFirst({ where: { id: where.productId, deletedAt: null } })
        : await db.ingredient.findFirst({ where: { id: where.ingredientId, deletedAt: null } });
    if (!item) throw new NotFoundException('Không tìm thấy mặt hàng');
    return { where, kind: ('kind' in item ? item.kind : 'product') as StockItemKind, shelfLifeDays: item.shelfLifeDays };
  }

  private async checkUsages(usages: { ingredientId: number; qty: number }[], db: Db) {
    for (const u of usages) if (!(u.qty > 0)) throw new BadRequestException('Số lượng trừ phải > 0');
    const ids = [...new Set(usages.map((u) => u.ingredientId))];
    const found = await db.ingredient.count({ where: { id: { in: ids }, deletedAt: null } });
    if (found !== ids.length) throw new NotFoundException('Không tìm thấy nguyên liệu');
  }

  private checkLotDates(mfgDate: string, expDate: string | null) {
    toDate(mfgDate);
    if (expDate != null) {
      toDate(expDate);
      if (expDate < mfgDate) throw new BadRequestException('HSD phải từ NSX trở đi');
    }
  }

  private checkUnitCost(unitCost: number | null | undefined) {
    if (unitCost != null && !(Number.isInteger(unitCost) && unitCost > 0)) throw new BadRequestException('Giá nhập phải > 0');
  }

  async create(dto: StockEntryInput, userId?: number): Promise<StockEntryView> {
    const date = dto.date ?? todayVN();
    toDate(date);
    const res = await this.prisma.$transaction(async (tx) => {
      let data: Prisma.StockEntryUncheckedCreateInput;
      let usages: { ingredientId: number; qty: number }[] = [];
      let diff: number | undefined;
      if (dto.kind === 'in' || dto.kind === 'produce') {
        if (!dto.key) throw new BadRequestException('Chọn mặt hàng');
        const item = await this.checkItem(dto.key, tx);
        if (dto.kind === 'produce' && item.kind === 'raw') throw new BadRequestException('Nguyên liệu thô chỉ nhập, không nấu');
        if (!((dto.qty ?? 0) > 0)) throw new BadRequestException('Số lượng phải > 0');
        const mfgDate = dto.mfgDate ?? date;
        const expDate =
          dto.expDate !== undefined ? dto.expDate : item.shelfLifeDays != null ? addDays(mfgDate, item.shelfLifeDays) : null;
        this.checkLotDates(mfgDate, expDate);
        if (dto.kind === 'in') this.checkUnitCost(dto.unitCost);
        if (dto.kind === 'produce') {
          usages = (dto.usages ?? (await this.usagePreview(dto.key, dto.qty!, tx))).map((u) => ({ ingredientId: u.ingredientId, qty: u.qty }));
          await this.checkUsages(usages, tx);
        }
        data = {
          kind: dto.kind,
          date: toDate(date),
          ...item.where,
          qty: dto.qty!,
          mfgDate: toDate(mfgDate),
          expDate: expDate == null ? null : toDate(expDate),
          unitCost: dto.kind === 'in' ? (dto.unitCost ?? null) : null,
          note: dto.note ?? null,
          createdById: userId,
        };
      } else if (dto.kind === 'discard' || dto.kind === 'count') {
        const lot = await this.findLot(dto.lotId, tx);
        if (dto.key && dto.key !== keyOf(lot)) throw new BadRequestException('Lô không thuộc mặt hàng này');
        const all = dto.kind === 'discard' && dto.all;
        if (all) {
          // Huỷ cả lô = kiểm kê 0 kèm lý do: đúng cả khi đơn cũ bị sửa về sau.
        } else if (dto.kind === 'discard' ? !((dto.qty ?? 0) > 0) : !((dto.qty ?? -1) >= 0)) {
          throw new BadRequestException(dto.kind === 'discard' ? 'Số lượng phải > 0' : 'Số đếm phải ≥ 0');
        }
        const kind = all ? 'count' : dto.kind;
        const qty = all ? 0 : dto.qty!;
        if (kind === 'count') {
          const sim = simulateStock((await this.load(date, tx)).input, date);
          diff = r3(qty - (sim.get(keyOf(lot))?.remaining.get(lot.id) ?? 0));
        }
        data = {
          kind,
          date: toDate(date),
          productId: lot.productId,
          ingredientId: lot.ingredientId,
          lotId: lot.id,
          qty,
          reason: dto.kind === 'discard' ? (dto.reason ?? 'other') : null,
          note: dto.note ?? null,
          createdById: userId,
        };
      } else {
        throw new BadRequestException('Loại phiếu không hợp lệ');
      }
      const e = await tx.stockEntry.create({ data: { ...data, usages: { create: usages } }, include: { usages: true } });
      const view = this.entryView(e, await this.usageNames([e], tx));
      await this.audit.log(userId, 'stockEntry', e.id, 'create', undefined, view, tx);
      return diff === undefined ? view : { ...view, diff };
    });
    this.events.emit('inventory');
    return res;
  }

  private async findLot(lotId: number | undefined, db: Db) {
    const lot = lotId == null ? null : await db.stockEntry.findFirst({ where: { id: lotId, deletedAt: null, kind: { in: LOT_KINDS } } });
    if (!lot) throw new NotFoundException('Không tìm thấy lô');
    return lot;
  }

  async update(id: number, dto: Omit<StockEntryInput, 'kind' | 'key' | 'lotId' | 'all'>, userId?: number): Promise<StockEntryView> {
    const res = await this.prisma.$transaction(async (tx) => {
      const cur = await tx.stockEntry.findFirst({ where: { id, deletedAt: null }, include: { usages: true } });
      if (!cur) throw new NotFoundException('Không tìm thấy phiếu');
      const before = this.entryView(cur, await this.usageNames([cur], tx));
      const date = dto.date ?? before.date;
      toDate(date);
      const qty = dto.qty ?? before.qty;
      const isLot = LOT_KINDS.includes(cur.kind);
      if (cur.kind === 'count' ? !(qty >= 0) : !(qty > 0)) throw new BadRequestException(cur.kind === 'count' ? 'Số đếm phải ≥ 0' : 'Số lượng phải > 0');
      const data: Prisma.StockEntryUncheckedUpdateInput = { date: toDate(date), qty };
      if (dto.note !== undefined) data.note = dto.note;
      if (isLot) {
        const mfgDate = dto.mfgDate ?? before.mfgDate ?? date;
        const expDate = dto.expDate !== undefined ? dto.expDate : before.expDate;
        this.checkLotDates(mfgDate, expDate);
        data.mfgDate = toDate(mfgDate);
        data.expDate = expDate == null ? null : toDate(expDate);
      }
      if (cur.kind === 'in' && dto.unitCost !== undefined) {
        this.checkUnitCost(dto.unitCost);
        data.unitCost = dto.unitCost;
      }
      if (cur.kind === 'discard' && dto.reason) data.reason = dto.reason;
      if (cur.kind === 'produce' && dto.usages) {
        await this.checkUsages(dto.usages, tx);
        await tx.stockUsage.deleteMany({ where: { entryId: id } });
        data.usages = { create: dto.usages.map((u) => ({ ingredientId: u.ingredientId, qty: u.qty })) };
      }
      const e = await tx.stockEntry.update({ where: { id }, data, include: { usages: true } });
      const after = this.entryView(e, await this.usageNames([e], tx));
      await this.audit.log(userId, 'stockEntry', id, 'update', before, after, tx);
      return after;
    });
    this.events.emit('inventory');
    return res;
  }

  async remove(id: number, userId?: number) {
    await this.prisma.$transaction(async (tx) => {
      const cur = await tx.stockEntry.findFirst({ where: { id, deletedAt: null }, include: { usages: true } });
      if (!cur) throw new NotFoundException('Không tìm thấy phiếu');
      const now = new Date();
      const adjusts = await tx.stockEntry.findMany({ where: { lotId: id, deletedAt: null }, select: { id: true } });
      await tx.stockEntry.updateMany({ where: { id: { in: [id, ...adjusts.map((a) => a.id)] } }, data: { deletedAt: now } });
      const before = { ...this.entryView(cur, await this.usageNames([cur], tx)), adjustIds: adjusts.map((a) => a.id) };
      await this.audit.log(userId, 'stockEntry', id, 'delete', before, undefined, tx);
    });
    this.events.emit('inventory');
    return { ok: true };
  }

  // ---------- Soạn hàng ----------

  /** Tồn dùng được cho ngày `date` của các món; null = món chưa theo dõi kho. */
  async availableFor(date: string, productIds: number[]): Promise<Map<number, number | null>> {
    const [data, tracked] = await Promise.all([
      this.load(date),
      this.prisma.stockEntry.findMany({ where: { productId: { in: productIds }, deletedAt: null }, distinct: ['productId'], select: { productId: true } }),
    ]);
    const avail = availableOn(data.input, date);
    const isTracked = new Set(tracked.map((t) => t.productId));
    // Đang theo dõi nhưng chưa có lô tới ngày này → 0, không phải null.
    return new Map(productIds.map((id) => [id, avail.get(productKey(id)) ?? (isTracked.has(id) ? 0 : null)]));
  }
}
