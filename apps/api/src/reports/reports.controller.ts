import { Controller, Get, Injectable, Module, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addDays,
  CUSTOMER_TYPES,
  CustomerType,
  daysBetween,
  debtAgeBucket,
  formatDate,
  ReportRow,
  ReportView,
  slotLabel,
  todayVN,
} from '@qlbh/shared';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { Roles } from '../common/auth';
import { usualSlots } from '../customers/customers.controller';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';
import { OrdersModule } from '../orders/orders.controller';
import { OrdersService } from '../orders/orders.service';

type Acc = { orders: number; revenue: number; profit: number; qty: number; label: string; extra?: ReportRow['extra'] };

function finish(map: Map<string, Acc>, totalRevenue: number): ReportRow[] {
  return [...map.entries()].map(([key, a]) => ({
    key,
    label: a.label,
    orders: a.orders,
    revenue: a.revenue,
    profit: a.profit,
    profitPct: a.revenue ? Math.round((a.profit / a.revenue) * 1000) / 10 : null,
    qty: a.qty,
    share: totalRevenue ? Math.round((a.revenue / totalRevenue) * 1000) / 10 : 0,
    extra: a.extra,
  }));
}

function bump(map: Map<string, Acc>, key: string, label: string, revenue: number, profit: number, qty = 0, countOrder = true) {
  const a = map.get(key) ?? { orders: 0, revenue: 0, profit: 0, qty: 0, label };
  a.orders += countOrder ? 1 : 0;
  a.revenue += revenue;
  a.profit += profit;
  a.qty += qty;
  map.set(key, a);
  return a;
}

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private orders: OrdersService,
  ) {}

  private load(from: string, to: string) {
    return this.prisma.order.findMany({
      where: { date: { gte: toDate(from), lte: toDate(to) }, deletedAt: null, deliveryStatus: { not: 'cancelled' } },
      include: { items: { include: { product: true } }, customer: true, stops: true },
      orderBy: [{ date: 'asc' }, { slotMinutes: 'asc' }, { id: 'asc' }],
    });
  }

  private kpi(rows: Awaited<ReturnType<ReportsService['load']>>) {
    const revenue = rows.reduce((s, o) => s + o.total, 0);
    const profit = rows.reduce((s, o) => s + o.profit, 0);
    return {
      revenue,
      profit,
      profitPct: revenue ? Math.round((profit / revenue) * 1000) / 10 : 0,
      orders: rows.length,
      avgOrder: rows.length ? Math.round(revenue / rows.length) : 0,
      days: new Set(rows.map((o) => isoDate(o.date))).size,
      unpaid: rows.filter((o) => !o.paid).reduce((s, o) => s + o.total, 0),
    };
  }

  async report(from: string, to: string): Promise<ReportView> {
    const len = daysBetween(from, to) + 1;
    const [rows, prevRows, lastOrders, owing, shippers] = await Promise.all([
      this.load(from, to),
      this.load(addDays(from, -len), addDays(from, -1)),
      this.prisma.order.groupBy({ by: ['customerId'], where: { deletedAt: null, deliveryStatus: { not: 'cancelled' } }, _max: { date: true } }),
      this.orders.debts(),
      this.prisma.shipper.findMany(),
    ]);
    const k = this.kpi(rows);

    const byDay = new Map<string, Acc>();
    const byProduct = new Map<string, Acc>();
    const byCustomer = new Map<string, Acc>();
    const byLocation = new Map<string, Acc>();
    const bySlot = new Map<string, Acc>();
    const paidByMethod = { cash: 0, transfer: 0, unknown: 0 };
    const owingByCustomer = new Map<number, number>();
    for (const d of owing) owingByCustomer.set(d.customerId, (owingByCustomer.get(d.customerId) ?? 0) + d.total);

    for (const o of rows) {
      const date = isoDate(o.date)!;
      bump(byDay, date, formatDate(date), o.total, o.profit);
      const c = bump(byCustomer, String(o.customerId), o.customer.name, o.total, o.profit);
      const last = lastOrders.find((x) => x.customerId === o.customerId)?._max.date;
      c.extra = { lastOrder: last ? formatDate(isoDate(last)!) : null, owing: owingByCustomer.get(o.customerId) ?? 0 };
      bump(byLocation, o.locationCode ?? '—', o.locationCode ?? '—', o.total, o.profit);
      bump(bySlot, String(o.slotMinutes ?? 'none'), slotLabel(o.slotMinutes), o.total, o.profit);
      for (const i of o.items) bump(byProduct, String(i.productId), i.product.name, i.amount, i.profit, Number(i.qty), false);
      if (o.paid) paidByMethod[(o.paymentMethod as 'cash' | 'transfer') ?? 'unknown'] += o.total;
    }
    for (const o of rows) {
      const seen = new Set<string>();
      for (const i of o.items) {
        if (seen.has(String(i.productId))) continue;
        seen.add(String(i.productId));
        byProduct.get(String(i.productId))!.orders += 1;
      }
    }

    // Theo người ship: tính trực tiếp từ các đơn còn hiệu lực (chưa huỷ/xoá) và điểm giao hiện tại,
    // không dùng tóm tắt lưu lúc xếp ship (sẽ cũ nếu đơn đổi sau lần xếp cuối).
    // Số phút = tổng phút giao các điểm (chưa gồm thời gian quay về).
    const byShipper = new Map<string, Acc>();
    const tripKeys = new Map<string, Set<string>>();
    for (const o of rows) {
      const st = o.stops[0];
      if (st?.shipperId == null) continue;
      const key = String(st.shipperId);
      const name = shippers.find((x) => x.id === st.shipperId)?.name ?? `#${st.shipperId}`;
      const a = bump(byShipper, key, name, o.total, 0);
      const trips = tripKeys.get(key) ?? new Set<string>();
      trips.add(`${st.planId}:${st.shipperTrip}`);
      tripKeys.set(key, trips);
      const cash = o.paid && o.paymentMethod === 'cash' && o.paidVia === 'delivery' ? o.total : 0;
      a.extra = { trips: trips.size, minutes: Number(a.extra?.minutes ?? 0) + st.minutes, cash: Number(a.extra?.cash ?? 0) + cash };
    }

    // Công nợ theo khách (toàn bộ, không theo kỳ).
    const today = todayVN();
    const debts = new Map<number, ReportView['debtsByCustomer'][number]>();
    for (const d of owing) {
      const r = debts.get(d.customerId) ?? {
        customerId: d.customerId,
        name: d.customerName,
        orders: 0,
        owing: 0,
        since: d.date,
        maxReminders: 0,
        age: { '0-3': 0, '4-7': 0, '>7': 0 },
      };
      r.orders += 1;
      r.owing += d.total;
      r.since = d.date < r.since ? d.date : r.since;
      r.maxReminders = Math.max(r.maxReminders, d.reminderCount);
      r.age[debtAgeBucket(daysBetween(d.date, today))] += d.total;
      debts.set(d.customerId, r);
    }

    return {
      from,
      to,
      kpi: k,
      prevKpi: this.kpi(prevRows),
      paidByMethod,
      byDay: finish(byDay, k.revenue).sort((a, b) => a.key.localeCompare(b.key)),
      byProduct: finish(byProduct, k.revenue).sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0)),
      byCustomer: finish(byCustomer, k.revenue).sort((a, b) => b.revenue - a.revenue),
      byLocation: finish(byLocation, k.revenue).sort((a, b) => b.revenue - a.revenue),
      bySlot: finish(bySlot, k.revenue).sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : Number(a.key) - Number(b.key))),
      byShipper: finish(byShipper, k.revenue),
      debtsByCustomer: [...debts.values()].sort((a, b) => b.owing - a.owing),
    };
  }

  /** Sổ đơn theo đúng cột SỔ ĐƠN (A..P) để quay lại Google Sheet khi cần. */
  async ordersWorkbook(from: string, to: string) {
    const rows = await this.prisma.order.findMany({
      where: { date: { gte: toDate(from), lte: toDate(to) }, deletedAt: null },
      include: { items: { include: { product: true }, orderBy: { id: 'asc' } }, customer: true, stops: true },
      orderBy: [{ date: 'asc' }, { slotMinutes: 'asc' }, { id: 'asc' }],
    });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('SỔ ĐƠN');
    // Đúng cột A..Q của SỔ ĐƠN thật; Thành tiền/Lãi đã gồm điều chỉnh của dòng (như công thức sheet). R, S là cột thêm.
    ws.addRow(['Ngày', 'Ca', 'Khách hàng', 'Tòa', 'Phòng', 'Món', 'SL', 'ĐVT', 'Đơn giá', 'Lãi/ĐVT', '± Điều chỉnh (đ)', 'Thành tiền', 'Lãi', 'Giờ giao / Ghi chú', 'Đã giao', 'Đã thu tiền', 'Thu nợ', 'Người ship', 'Huỷ']);
    const today = todayVN();
    for (const o of rows) {
      const owing = !o.paid && o.deliveryStatus !== 'cancelled' && (o.deliveryStatus === 'delivered' || isoDate(o.date)! < today);
      const thuNo = o.paid && o.paidVia === 'debt' ? '✔ Thu nợ' : owing ? 'Còn nợ' : '';
      // Đơn chỉ còn điều chỉnh (không dòng món) vẫn phải có 1 dòng để tổng Thành tiền khớp.
      const lines = o.items.length ? o.items : o.adjustment ? [null] : [];
      lines.forEach((i, idx) => {
        const adj = idx === 0 ? o.adjustment : 0;
        ws.addRow([
          formatDate(isoDate(o.date)!),
          o.slotMinutes == null ? '' : slotLabel(o.slotMinutes),
          o.customer.name,
          o.locationCode ?? '',
          o.room ?? '',
          i?.product.name ?? '',
          i ? Number(i.qty) : '',
          i?.product.unit ?? '',
          i?.unitPrice ?? '',
          i?.unitProfit ?? '',
          adj || '',
          (i?.amount ?? 0) + adj,
          (i?.profit ?? 0) + adj,
          idx === 0 ? [o.note, o.adjustmentReason].filter(Boolean).join(' · ') : '',
          o.deliveryStatus === 'delivered',
          o.paid,
          thuNo,
          o.stops[0]?.label ?? '',
          o.deliveryStatus === 'cancelled',
        ]);
      });
    }
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return wb;
  }

  /** Danh mục khách, món, bảng giá (bỏ bản ghi đã xoá mềm); cột Bảng giá trùng sheet BẢNG GIÁ để nhập lại được. */
  async dataWorkbook() {
    const [customers, slots, products] = await Promise.all([
      this.prisma.customer.findMany({ where: { deletedAt: null }, include: { addresses: { orderBy: { id: 'asc' } } }, orderBy: { name: 'asc' } }),
      usualSlots(this.prisma),
      this.prisma.product.findMany({
        where: { deletedAt: null },
        include: { prices: { where: { deletedAt: null }, orderBy: [{ tier: 'asc' }, { effectiveFrom: 'asc' }] } },
        orderBy: [{ group: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);
    const tier = (t: string) => (t === 'wholesale' ? 'Sỉ' : 'Lẻ');
    const wb = new ExcelJS.Workbook();
    const sheet = (name: string, header: string[], rows: unknown[][]) => {
      const ws = wb.addWorksheet(name);
      ws.addRow(header);
      ws.addRows(rows);
      ws.getRow(1).font = { bold: true };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      return ws;
    };
    sheet(
      'Khách hàng',
      ['Tên', 'Tên gọi khác', 'SĐT', 'Loại', 'Tòa', 'Phòng', 'Địa chỉ khác', 'Mức giá', 'Ca hay dùng', 'Tự lấy', 'Ghi chú', 'Lưu trữ'],
      customers.map((c) => {
        const slot = slots.get(c.id);
        return [
          c.name,
          c.aliases.join(', '),
          c.phone ?? '',
          CUSTOMER_TYPES[c.type as CustomerType] ?? c.type,
          c.locationCode ?? '',
          c.room ?? '',
          c.addresses.map((a) => [a.locationCode, a.room].filter(Boolean).join(' ')).join(', '),
          tier(c.priceTier),
          slot == null ? '' : slotLabel(slot),
          c.pickup,
          c.note ?? '',
          c.archived,
        ];
      }),
    );
    sheet(
      'Món',
      ['Tên món', 'Nhóm', 'ĐVT', 'Cho SL lẻ', 'Đơn vị phụ', 'Hệ số đơn vị phụ', 'Ngừng bán', 'Ghi chú'],
      products.map((p) => [p.name, p.group, p.unit, p.allowDecimal, p.subUnit ?? '', p.subUnitFactor == null ? '' : Number(p.subUnitFactor), !p.active, p.note ?? '']),
    );
    const prices = sheet(
      'Bảng giá',
      ['Tên món', 'Nhóm', 'ĐVT', 'Giá bán (đ)', 'Lãi / ĐVT (đ)', 'Giá vốn (đ)', '% Lãi', 'Áp dụng từ ngày', 'Ngừng bán', 'Ghi chú', 'Mức giá'],
      products.flatMap((p) =>
        p.prices.map((x) => [
          p.name,
          p.group,
          p.unit,
          x.price,
          x.profit,
          x.price - x.profit,
          x.price ? Math.round((x.profit / x.price) * 100) / 100 : '',
          formatDate(isoDate(x.effectiveFrom)!),
          !p.active,
          p.note ?? '',
          tier(x.tier),
        ]),
      ),
    );
    prices.getColumn(7).numFmt = '0%';
    return wb;
  }

  async reportWorkbook(from: string, to: string) {
    const r = await this.report(from, to);
    const wb = new ExcelJS.Workbook();
    const sheet = (name: string, rows: ReportRow[], extraCols: string[] = []) => {
      const ws = wb.addWorksheet(name);
      ws.addRow(['Mục', 'Số đơn', 'SL', 'Doanh thu', 'Lãi', '% lãi', 'Tỉ trọng %', ...extraCols]);
      for (const x of rows) ws.addRow([x.label, x.orders, x.qty, x.revenue, x.profit, x.profitPct, x.share, ...extraCols.map((c) => x.extra?.[c] ?? '')]);
      ws.getRow(1).font = { bold: true };
    };
    sheet('Theo ngày', r.byDay);
    sheet('Theo món', r.byProduct);
    sheet('Theo khách', r.byCustomer, ['lastOrder', 'owing']);
    sheet('Theo tòa', r.byLocation);
    sheet('Theo ca', r.bySlot);
    sheet('Theo người ship', r.byShipper, ['trips', 'minutes', 'cash']);
    const ws = wb.addWorksheet('Công nợ');
    ws.addRow(['Khách', 'Số đơn nợ', 'Tiền chưa thu', 'Nợ từ ngày', 'Nhắc', '0–3 ngày', '4–7 ngày', '> 7 ngày']);
    for (const d of r.debtsByCustomer) {
      ws.addRow([d.name, d.orders, d.owing, formatDate(d.since), d.maxReminders ? `Đã nhắc ${d.maxReminders} lần` : 'Chưa nhắc', d.age['0-3'], d.age['4-7'], d.age['>7']]);
    }
    ws.getRow(1).font = { bold: true };
    return wb;
  }
}

const defaultRange = (from?: string, to?: string) => {
  const today = todayVN();
  return { from: from || `${today.slice(0, 7)}-01`, to: to || today };
};

async function sendXlsx(wb: ExcelJS.Workbook, res: Response, name: string) {
  const buf = await wb.xlsx.writeBuffer();
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${name}"`,
  });
  return new StreamableFile(Buffer.from(buf));
}

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private svc: ReportsService) {}

  @Roles('admin')
  @Get()
  report(@Query('from') from?: string, @Query('to') to?: string) {
    const r = defaultRange(from, to);
    return this.svc.report(r.from, r.to);
  }

  @Roles('admin')
  @Get('export/orders.xlsx')
  async exportOrders(@Res({ passthrough: true }) res: Response, @Query('from') from?: string, @Query('to') to?: string) {
    const r = defaultRange(from, to);
    return sendXlsx(await this.svc.ordersWorkbook(r.from, r.to), res, `so-don_${r.from}_${r.to}.xlsx`);
  }

  @Roles('admin')
  @Get('export/report.xlsx')
  async exportReport(@Res({ passthrough: true }) res: Response, @Query('from') from?: string, @Query('to') to?: string) {
    const r = defaultRange(from, to);
    return sendXlsx(await this.svc.reportWorkbook(r.from, r.to), res, `bao-cao_${r.from}_${r.to}.xlsx`);
  }

  @Roles('admin')
  @Get('export/data.xlsx')
  async exportData(@Res({ passthrough: true }) res: Response) {
    return sendXlsx(await this.svc.dataWorkbook(), res, `du-lieu_${todayVN()}.xlsx`);
  }
}

@Module({ imports: [OrdersModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
