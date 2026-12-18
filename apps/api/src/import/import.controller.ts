import { BadRequestException, Body, Controller, Module, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { fold, parseOrderCode } from '@qlbh/shared';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';
import { OrdersModule } from '../orders/orders.controller';
import { nextOrderCode, OrdersService } from '../orders/orders.service';
import { analyze, Analysis, canonicalName, cleanName, customerKey, CustomerMergeDecision, DateFormat, ImportWarning, ProductMapRow, sheetDayTotals } from './parse';

export class ImportDto {
  @IsOptional() @IsIn(['dmy', 'mdy']) dateFormat?: DateFormat;
  @IsOptional() @IsString() moneyMultiplier?: string;
  /** JSON: { productMap, customerMerges, expectedTotalOwing } — chỉ dùng cho commit. */
  @IsOptional() @IsString() decisions?: string;
}

type CsvFiles = Partial<Record<'prices' | 'orders' | 'debts', Express.Multer.File[]>>;

interface Decisions {
  productMap?: { sourceName: string; baseName: string; tier: 'retail' | 'wholesale'; effectiveFrom: string }[];
  customerMerges?: CustomerMergeDecision[];
  expectedTotalOwing?: number;
}

const FILES = FileFieldsInterceptor(
  [
    { name: 'prices', maxCount: 1 },
    { name: 'orders', maxCount: 1 },
    { name: 'debts', maxCount: 1 },
  ],
  { limits: { fileSize: 5 * 1024 * 1024 } },
);

@ApiTags('import')
@Roles('admin')
@Controller('import')
export class ImportController {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsGateway,
    private orders: OrdersService,
  ) {}

  private read(files: CsvFiles | undefined, dto: ImportDto): Analysis {
    const text = (k: keyof CsvFiles) => files?.[k]?.[0]?.buffer.toString('utf8');
    const input = { prices: text('prices'), orders: text('orders'), debts: text('debts') };
    if (!input.prices && !input.orders && !input.debts) throw new BadRequestException('Chưa chọn file CSV nào');
    const k = dto.moneyMultiplier ? Number(dto.moneyMultiplier) : undefined;
    if (k !== undefined && !(k > 0)) throw new BadRequestException('Hệ số tiền phải > 0');
    return analyze({ ...input, dateFormat: dto.dateFormat, moneyMultiplier: k });
  }

  /** Đọc thử: định dạng phát hiện, số lượng, ánh xạ món, gợi ý gộp khách, tòa mới, cảnh báo. */
  @Post('preview')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FILES)
  async preview(@UploadedFiles() files: CsvFiles, @Body() dto: ImportDto) {
    const a = this.read(files, dto);
    const [products, locations, existingOrders] = await Promise.all([
      this.prisma.product.findMany({ where: { deletedAt: null }, select: { name: true } }),
      this.prisma.location.findMany({ select: { code: true } }),
      importedOrders(this.prisma, a),
    ]);
    for (const o of a.orders) {
      const msg = keptReason(existingOrders.get(o.key));
      if (msg) a.warnings.push({ file: 'orders', row: o.rows[0], message: msg });
    }
    const existing = new Set(products.map((p) => fold(p.name)));
    const known = new Set(locations.map((l) => l.code));
    return {
      dateFormat: a.dateFormat,
      moneyMultiplier: a.moneyMultiplier,
      counts: {
        priceRows: a.priceRows.length,
        ledgerRows: a.ledgerRows,
        orders: a.orders.length,
        // Sau khi áp mọi gợi ý gộp (web mặc định chọn hết).
        customers: new Set(a.orders.map((o) => customerKey(canonicalName(o.name, o.locationCode, o.room, a.merges), o.locationCode, o.room))).size,
        debtRows: a.debts.length,
        debtMatchedOrders: a.debtByOrder.size,
      },
      products: a.products.map((p) => ({ ...p, exists: existing.has(fold(p.baseName)) })),
      customerMerges: a.merges,
      newLocations: newLocations(a, known),
      warnings: a.warnings,
    };
  }

  @Post('commit')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FILES)
  async commit(@UploadedFiles() files: CsvFiles, @Body() dto: ImportDto, @CurrentUser() user: AuthUser) {
    const a = this.read(files, dto);
    const dec = parseDecisions(dto.decisions);
    const productMap = applyProductMap(a.products, dec.productMap ?? []);
    const merges = dec.customerMerges ?? [];
    const keptOrders: ImportWarning[] = [];

    const counts = await this.prisma.$transaction(
      async (tx) => {
        const c = { products: 0, prices: 0, pricesUpdated: 0, customers: 0, orders: 0, kept: 0, reminders: 0, locations: 0 };

        // Tòa/điểm giao chưa có: tạo mặc định 20 phút, xa.
        const known = new Set((await tx.location.findMany({ select: { code: true } })).map((l) => l.code));
        const locs = newLocations(a, known);
        if (locs.length) c.locations = (await tx.location.createMany({ data: locs.map((code) => ({ code, minutes: 20, far: true })), skipDuplicates: true })).count;

        // Món: gom theo tên gốc (không dấu), dùng lại món đã có.
        const decimal = new Set(a.orders.flatMap((o) => o.items.filter((i) => !Number.isInteger(i.qty)).map((i) => fold(i.productName))));
        // Món/khách/mức giá đã xoá mềm (đã ghép, đã xoá) không dùng để khớp.
        const byName = new Map((await tx.product.findMany({ where: { deletedAt: null } })).map((p) => [fold(p.name), p]));
        const mapped: (ProductMapRow & { productId: number })[] = [];
        for (const m of productMap) {
          const key = fold(m.baseName);
          let p = byName.get(key);
          const needDecimal = decimal.has(fold(m.sourceName));
          if (!p) {
            p = await tx.product.create({ data: { name: m.baseName, unit: m.unit || 'phần', group: m.group, allowDecimal: needDecimal, active: !m.inactive } });
            byName.set(key, p);
            c.products++;
          } else if (needDecimal && !p.allowDecimal) {
            p = await tx.product.update({ where: { id: p.id }, data: { allowDecimal: true } });
            byName.set(key, p);
          }
          mapped.push({ ...m, productId: p.id });
        }
        // Một tên sheet có thể có nhiều dòng giá (khác ngày) ghép vào món gốc khác nhau:
        // dòng đơn lấy món của dòng giá có ngày áp dụng gần nhất ≤ ngày đơn (không có thì dòng sớm nhất).
        const productById = new Map([...byName.values()].map((p) => [p.id, p]));
        const productFor = (name: string, date: string) => {
          const ms = mapped.filter((m) => fold(m.sourceName) === fold(name)).sort((x, y) => x.effectiveFrom.localeCompare(y.effectiveFrom));
          return productById.get((ms.filter((m) => m.effectiveFrom <= date).pop() ?? ms[0]).productId)!;
        };

        // Giá: trùng (món, bậc, ngày) thì BẢNG GIÁ thắng giá suy ra từ SỔ ĐƠN.
        const prices = new Map<string, { productId: number; tier: string; effectiveFrom: string; price: number; profit: number }>();
        for (const m of [...mapped].sort((x, y) => (x.source === y.source ? 0 : x.source === 'orders' ? -1 : 1))) {
          if (!m.price || m.price <= 0) continue;
          const { productId } = m;
          prices.set(`${productId}|${m.tier}|${m.effectiveFrom}`, { productId, tier: m.tier, effectiveFrom: m.effectiveFrom, price: m.price, profit: m.profit ?? 0 });
        }
        for (const p of prices.values()) {
          const effectiveFrom = toDate(p.effectiveFrom);
          const old = await tx.price.findFirst({ where: { productId: p.productId, tier: p.tier, effectiveFrom, deletedAt: null } });
          if (!old) {
            await tx.price.create({ data: { ...p, effectiveFrom, createdById: user.id } });
            c.prices++;
          } else if (old.price !== p.price || old.profit !== p.profit) {
            await tx.price.update({ where: { id: old.id }, data: { price: p.price, profit: p.profit } });
            c.pricesUpdated++;
          }
        }

        // Khách: tên sau gộp + tòa + phòng; khớp khách cũ theo tên hoặc tên khác.
        const customers = await tx.customer.findMany({ where: { deletedAt: null } });
        const customerOf = new Map<string, (typeof customers)[number]>();
        const findCustomer = (name: string, loc: string | null, room: string | null) =>
          customers.find((x) => x.locationCode === loc && x.room === room && [x.name, ...x.aliases].some((n) => fold(n) === fold(name)));
        const aliasAdds = new Map<number, Set<string>>();

        // Bộ đếm mã mỗi ngày ≥ số lớn nhất trên sheet, để mã cấp mới (đơn thiếu mã, đơn tạo sau) không đụng mã sheet.
        const maxOfDay = new Map<string, number>();
        for (const o of a.orders) {
          const pc = o.code ? parseOrderCode(o.code) : null;
          if (pc && pc.n > (maxOfDay.get(pc.date) ?? 0)) maxOfDay.set(pc.date, pc.n);
        }
        for (const [date, n] of maxOfDay) {
          await tx.$executeRaw`
            INSERT INTO "OrderCodeCounter" ("date", "last") VALUES (${date}::date, ${n})
            ON CONFLICT ("date") DO UPDATE SET "last" = GREATEST("OrderCodeCounter"."last", EXCLUDED."last")`;
        }

        const existingOrders = await importedOrders(tx, a);
        for (const o of a.orders) {
          // Đơn đã xoá hoặc đã sửa trong app sau lần nhập trước: giữ bản app, báo cho admin.
          const existing = existingOrders.get(o.key);
          const kept = keptReason(existing);
          if (kept) {
            keptOrders.push({ file: 'orders', row: o.rows[0], message: kept });
            c.kept++;
            continue;
          }
          const name = canonicalName(o.name, o.locationCode, o.room, merges);
          const ck = customerKey(name, o.locationCode, o.room);
          let cust = customerOf.get(ck) ?? findCustomer(name, o.locationCode, o.room);
          if (!cust) {
            cust = await tx.customer.create({ data: { name, locationCode: o.locationCode, room: o.room } });
            customers.push(cust);
            c.customers++;
          }
          customerOf.set(ck, cust);
          if (fold(o.name) !== fold(cust.name) && !cust.aliases.some((x) => fold(x) === fold(o.name))) {
            const s = aliasAdds.get(cust.id) ?? new Set();
            if (![...s].some((x) => fold(x) === fold(o.name))) s.add(o.name);
            aliasAdds.set(cust.id, s);
          }

          // Đơn: upsert theo importKey, thay toàn bộ dòng món và lần nhắc nợ.
          const d = a.debtByOrder.get(o.key);
          const viaDebt = !!d?.paid;
          const paid = o.paid || viaDebt;
          const note = o.notes.join(' · ') || null;
          const data = {
            date: toDate(o.date),
            slotMinutes: o.slotMinutes,
            customerId: cust.id,
            locationCode: o.locationCode,
            room: o.room,
            note,
            adjustment: o.adjustment,
            adjustmentReason: o.adjustment ? (note ?? 'Điều chỉnh từ sổ cũ') : null,
            total: o.items.reduce((s, i) => s + i.amount, 0) + o.adjustment,
            profit: o.items.reduce((s, i) => s + i.profit, 0) + o.adjustment,
            deliveryStatus: o.cancelled ? 'cancelled' : o.delivered ? 'delivered' : 'pending',
            deliveredAt: o.delivered && !o.cancelled ? toDate(o.date) : null,
            paid,
            paidAt: paid ? toDate(viaDebt ? (d!.paidAt ?? o.date) : o.date) : null,
            paidVia: paid ? (viaDebt ? 'debt' : 'delivery') : null,
            reminderCount: d?.reminderCount ?? 0,
            lastRemindedAt: d?.remindedAt ? toDate(d.remindedAt) : null,
            debtNote: d?.note ?? null,
            pickup: cust.pickup,
          };
          // Mã: lấy mã sheet nếu chưa thuộc đơn khác; không thì giữ mã hiện có hoặc cấp mới.
          let code = existing?.code;
          if (o.code && o.code !== code) {
            const owner = await tx.order.findUnique({ where: { code: o.code }, select: { id: true } });
            if (!owner) code = o.code;
            else {
              a.warnings.push({
                file: 'orders',
                row: o.rows[0],
                message: `Mã đơn "${o.code}" đã là mã của đơn #${owner.id} — ${code ? `giữ mã ${code}` : 'cấp mã mới'}`,
              });
            }
          }
          code ??= await nextOrderCode(tx, o.date);
          // Ghi lại version sau lần nhập này; app sửa đơn thì version tăng → lần nhập sau không ghi đè.
          const version = (existing?.version ?? 0) + 1;
          const order = await tx.order.upsert({
            where: { importKey: o.key },
            create: { ...data, code, importKey: o.key, createdById: user.id, version, importedVersion: version },
            update: { ...data, code, version, importedVersion: version },
          });
          await tx.orderItem.deleteMany({ where: { orderId: order.id } });
          if (o.items.length) {
            await tx.orderItem.createMany({
              data: o.items.map((i) => {
                const p = productFor(i.productName, o.date);
                return {
                  orderId: order.id,
                  productId: p.id,
                  productName: p.name,
                  unit: p.unit,
                  qty: new Prisma.Decimal(i.qty),
                  unitPrice: i.unitPrice,
                  unitProfit: i.unitProfit,
                  amount: i.amount,
                  profit: i.profit,
                };
              }),
            });
          }
          await tx.debtReminder.deleteMany({ where: { orderId: order.id, channel: 'sheet' } });
          const n = data.reminderCount;
          if (n) {
            // Chỉ biết ngày của lần nhắc cuối; các lần trước để trống.
            await tx.debtReminder.createMany({
              data: Array.from({ length: n }, (_, i) => ({ orderId: order.id, at: i === n - 1 ? data.lastRemindedAt : null, channel: 'sheet' })),
            });
            c.reminders += n;
          }
          c.orders++;
        }
        for (const [id, names] of aliasAdds) {
          const cust = customers.find((x) => x.id === id)!;
          await tx.customer.update({ where: { id }, data: { aliases: [...cust.aliases, ...names] } });
        }

        await this.audit.log(
          user.id,
          'import',
          'sheet',
          'commit',
          null,
          { files: Object.fromEntries(Object.entries(files ?? {}).map(([k, f]) => [k, f[0]?.originalname])), counts: c, decisions: dec, warnings: a.warnings.length },
          tx,
        );
        return c;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    this.events.emit('orders');
    this.events.emit('catalog');
    this.events.emit('debts');
    if (counts.locations) this.events.emit('config');

    return { ...counts, keptOrders, warnings: [...a.warnings, ...keptOrders], reconciliation: await this.reconcile(a, dec.expectedTotalOwing) };
  }

  /** So doanh thu/lãi từng ngày giữa sheet và các đơn nhập từ sheet (có importKey; bỏ đơn nhập tay trong app). */
  private async reconcile(a: Analysis, expectedTotalOwing?: number) {
    const sheet = sheetDayTotals(a.orders);
    const dates = [...sheet.keys()].sort();
    const db = await this.prisma.order.groupBy({
      by: ['date'],
      where: { date: { in: dates.map(toDate) }, importKey: { not: null }, deletedAt: null, deliveryStatus: { not: 'cancelled' } },
      _sum: { total: true, profit: true },
    });
    const dbOf = new Map(db.map((r) => [isoDate(r.date)!, r._sum]));
    const days = dates.map((date) => {
      const s = sheet.get(date)!;
      const dbRevenue = dbOf.get(date)?.total ?? 0;
      const dbProfit = dbOf.get(date)?.profit ?? 0;
      return {
        date,
        sheetRevenue: s.revenue,
        dbRevenue,
        sheetProfit: s.profit,
        dbProfit,
        diff: dbRevenue - s.revenue,
        profitDiff: dbProfit - s.profit,
      };
    });
    const owing = expectedTotalOwing == null ? undefined : { expected: expectedTotalOwing, actual: (await this.orders.debtSummary({ importKey: { not: null } })).totalOwing };
    return {
      days,
      ok: days.every((d) => d.diff === 0 && d.profitDiff === 0) && (!owing || owing.expected === owing.actual),
      ...(owing ? { owing } : {}),
    };
  }
}

/** Đơn đã có trong DB theo khoá nhập của các đơn trên sheet. */
async function importedOrders(db: Prisma.TransactionClient, a: Analysis) {
  const rows = await db.order.findMany({
    where: { importKey: { in: a.orders.map((o) => o.key) } },
    select: { importKey: true, code: true, version: true, importedVersion: true, deletedAt: true },
  });
  return new Map(rows.map((r) => [r.importKey!, r]));
}

/** Lý do không ghi đè đơn đã có khi nhập lại; null = được ghi đè từ sheet. */
function keptReason(e?: { code: string; version: number; importedVersion: number | null; deletedAt: Date | null }) {
  if (!e) return null;
  if (e.deletedAt) return `Đơn ${e.code} đã xoá trong app — không nhập lại`;
  if (e.version !== e.importedVersion) return `Đơn ${e.code} đã sửa trong app sau lần nhập trước — giữ bản app, không ghi đè từ sheet`;
  return null;
}

function newLocations(a: Analysis, known: Set<string>) {
  return [...new Set(a.orders.map((o) => o.locationCode).filter((x): x is string => !!x && !known.has(x)))].sort();
}

function parseDecisions(raw?: string): Decisions {
  if (!raw) return {};
  let d: Decisions;
  try {
    d = JSON.parse(raw);
  } catch {
    throw new BadRequestException('decisions không phải JSON hợp lệ');
  }
  if (!d || typeof d !== 'object') throw new BadRequestException('decisions phải là object');
  if (d.productMap != null && !Array.isArray(d.productMap)) throw new BadRequestException('productMap phải là mảng');
  if (d.customerMerges != null && !Array.isArray(d.customerMerges)) throw new BadRequestException('customerMerges phải là mảng');
  for (const g of d.customerMerges ?? []) {
    if (typeof g?.keep !== 'string' || !g.keep.trim() || !Array.isArray(g.merge) || g.merge.some((x) => typeof x !== 'string')) {
      throw new BadRequestException('customerMerges: mỗi nhóm cần keep (chuỗi) và merge (mảng chuỗi)');
    }
  }
  if (d.expectedTotalOwing != null && !Number.isFinite(Number(d.expectedTotalOwing))) throw new BadRequestException('expectedTotalOwing phải là số');
  if (d.expectedTotalOwing != null) d.expectedTotalOwing = Math.round(Number(d.expectedTotalOwing));
  return d;
}

/** Áp chỉnh sửa của admin (baseName, tier, effectiveFrom) lên ánh xạ tự động; giá/lãi luôn lấy từ file. */
function applyProductMap(auto: ProductMapRow[], edits: NonNullable<Decisions['productMap']>): ProductMapRow[] {
  // Món trùng tên (khác ngày áp dụng) khớp lần lượt theo thứ tự trong bảng xem trước.
  const byName = new Map<string, (typeof edits)[number][]>();
  for (const e of edits) {
    const k = fold(String(e?.sourceName ?? ''));
    byName.set(k, [...(byName.get(k) ?? []), e]);
  }
  return auto.map((m) => {
    const e = byName.get(fold(m.sourceName))?.shift();
    if (!e) return m;
    const baseName = cleanName(String(e.baseName ?? ''));
    if (!baseName) throw new BadRequestException(`"${m.sourceName}": tên món gốc trống`);
    if (e.tier !== 'retail' && e.tier !== 'wholesale') throw new BadRequestException(`"${m.sourceName}": bậc giá phải là retail hoặc wholesale`);
    const t = toDate(String(e.effectiveFrom));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e.effectiveFrom)) || isNaN(t.getTime()) || isoDate(t) !== e.effectiveFrom) {
      throw new BadRequestException(`"${m.sourceName}": ngày áp dụng không hợp lệ`);
    }
    return { ...m, baseName, tier: e.tier, effectiveFrom: e.effectiveFrom };
  });
}

@Module({ imports: [OrdersModule], controllers: [ImportController] })
export class ImportModule {}
