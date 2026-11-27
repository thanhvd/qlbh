import { Controller, Get, Injectable, Module, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addDays,
  daysBetween,
  debtAgeBucket,
  formatDate,
  ReportRow,
  ReportView,
  ShipperSummary,
  slotLabel,
  todayVN,
} from '@qlbh/shared';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { Roles } from '../common/auth';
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
    const [rows, prevRows, lastOrders, owing, plans, shippers] = await Promise.all([
      this.load(from, to),
      this.load(addDays(from, -len), addDays(from, -1)),
      this.prisma.order.groupBy({ by: ['customerId'], where: { deletedAt: null }, _max: { date: true } }),
      this.orders.debts('owing'),
      this.prisma.dispatchPlan.findMany({ where: { date: { gte: toDate(from), lte: toDate(to) } } }),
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

    // Theo người ship: từ tóm tắt các lần xếp ship + tiền mặt thu khi giao.
    const byShipper = new Map<string, Acc>();
    for (const p of plans) {
      for (const s of p.summary as unknown as ShipperSummary[]) {
        const name = shippers.find((x) => x.id === s.shipperId)?.name ?? `#${s.shipperId}`;
        const a = bump(byShipper, String(s.shipperId), name, 0, 0, 0, false);
        a.orders += s.orders;
        a.extra = { trips: Number(a.extra?.trips ?? 0) + s.trips, minutes: Number(a.extra?.minutes ?? 0) + s.totalMinutes, cash: Number(a.extra?.cash ?? 0) };
      }
    }
    for (const o of rows) {
      const sid = o.stops[0]?.shipperId;
      if (sid == null) continue;
      const a = byShipper.get(String(sid));
      if (!a) continue;
      a.revenue += o.total;
      if (o.paid && o.paymentMethod === 'cash' && o.paidVia === 'delivery') a.extra = { ...a.extra, cash: Number(a.extra?.cash ?? 0) + o.total };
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
}

@Module({ imports: [OrdersModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
