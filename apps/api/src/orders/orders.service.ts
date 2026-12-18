import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  addDays,
  DaySummary,
  daysBetween,
  debtColor,
  debtStatus,
  DebtSummary,
  DeliveryStatus,
  formatDate,
  formatOrderCode,
  formatVnd,
  lineTotals,
  OrderView,
  PriceTier,
  resolvePrice,
  todayVN,
} from '@qlbh/shared';
import { AuditService } from '../common/audit.service';
import { AuthUser, isAdmin } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';
import { SettingsService } from '../config/config.controller';
import { cleanAddress } from '../customers/customers.controller';

export interface OrderInput {
  date: string;
  slotMinutes?: number | null;
  customerId?: number;
  newCustomer?: { name: string; phone?: string; locationCode?: string; room?: string };
  locationCode?: string | null;
  room?: string | null;
  note?: string | null;
  adjustment?: number;
  adjustmentReason?: string | null;
  pickup?: boolean;
  items: { productId: number; qty: number }[];
  version?: number;
}

export interface StatusInput {
  deliveryStatus?: DeliveryStatus;
  paid?: boolean;
  paymentMethod?: 'cash' | 'transfer' | null;
  paidVia?: 'delivery' | 'debt';
  debtNote?: string | null;
}

export const ORDER_INCLUDE = {
  customer: true,
  items: { orderBy: { id: 'asc' } },
  stops: true,
} satisfies Prisma.OrderInclude;

type OrderFull = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/** Cấp mã đơn kế tiếp của ngày giao; dòng bộ đếm bị khoá tới hết transaction nên tạo đồng thời không trùng số. */
export async function nextOrderCode(tx: Prisma.TransactionClient, date: string) {
  toDate(date); // ngày sai → 400 trước khi chạm SQL
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "OrderCodeCounter" ("date", "last") VALUES (${date}::date, 1)
    ON CONFLICT ("date") DO UPDATE SET "last" = "OrderCodeCounter"."last" + 1
    RETURNING "last"`;
  return formatOrderCode(date, last);
}

/** Khách chưa bị gộp (xoá mềm); không có → 404. */
async function liveCustomer(tx: Prisma.TransactionClient, id: number) {
  const c = await tx.customer.findFirst({ where: { id, deletedAt: null } });
  if (!c) throw new NotFoundException('Không tìm thấy khách');
  return c;
}

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsGateway,
    private settings: SettingsService,
  ) {}

  toView(o: OrderFull, today: string, closed: Set<string>): OrderView {
    const date = isoDate(o.date)!;
    const stop = o.stops[0];
    const debt = { date, deliveryStatus: o.deliveryStatus as DeliveryStatus, paid: o.paid, reminderCount: o.reminderCount };
    const status = debtStatus(debt, today);
    return {
      id: o.id,
      code: o.code,
      date,
      slotMinutes: o.slotMinutes,
      customerId: o.customerId,
      customerName: o.customer.name,
      customerPhone: o.customer.phone,
      locationCode: o.locationCode,
      room: o.room,
      note: o.note,
      adjustment: o.adjustment,
      adjustmentReason: o.adjustmentReason,
      total: o.total,
      profit: o.profit,
      deliveryStatus: o.deliveryStatus as DeliveryStatus,
      paid: o.paid,
      paidAt: isoDate(o.paidAt),
      paymentMethod: o.paymentMethod as OrderView['paymentMethod'],
      paidVia: o.paidVia as OrderView['paidVia'],
      reminderCount: o.reminderCount,
      lastRemindedAt: isoDate(o.lastRemindedAt),
      debtNote: o.debtNote,
      pickup: o.pickup,
      version: o.version,
      items: o.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.productName,
        unit: i.unit,
        qty: Number(i.qty),
        unitPrice: i.unitPrice,
        unitProfit: i.unitProfit,
        amount: i.amount,
        profit: i.profit,
      })),
      dispatchLabel: stop?.label ?? null,
      shipperId: stop?.shipperId ?? null,
      eta: stop?.eta ?? null,
      debtStatus: status,
      debtColor: debtColor(debt, today),
      daysOwed: status === 'owing' ? Math.max(0, daysBetween(date, today)) : 0,
      locked: closed.has(date),
    };
  }

  async closedSet(): Promise<Set<string>> {
    const rows = await this.prisma.closedDay.findMany();
    return new Set(rows.map((r) => isoDate(r.date)!));
  }

  async views(where: Prisma.OrderWhereInput, orderBy: Prisma.OrderOrderByWithRelationInput[] = [{ date: 'asc' }, { slotMinutes: 'asc' }, { locationCode: 'asc' }, { room: 'asc' }]) {
    const [rows, closed] = await Promise.all([
      this.prisma.order.findMany({ where: { deletedAt: null, ...where }, include: ORDER_INCLUDE, orderBy }),
      this.closedSet(),
    ]);
    const today = todayVN();
    return rows.map((o) => this.toView(o, today, closed));
  }

  async one(id: number) {
    const [v] = await this.views({ id });
    if (!v) throw new NotFoundException('Không tìm thấy đơn');
    return v;
  }

  listDay(date: string) {
    return this.views({ date: toDate(date) });
  }

  async daySummary(date: string): Promise<DaySummary> {
    const orders = (await this.listDay(date)).filter((o) => o.deliveryStatus !== 'cancelled');
    return {
      date,
      orders: orders.length,
      revenue: orders.reduce((s, o) => s + o.total, 0),
      profit: orders.reduce((s, o) => s + (o.profit ?? 0), 0),
      notDelivered: orders.filter((o) => o.deliveryStatus === 'pending').length,
      unpaidAmount: orders.filter((o) => !o.paid).reduce((s, o) => s + o.total, 0),
      closed: await this.settings.isClosed(date),
    };
  }

  /** Admin sửa mọi ngày; người nhập chỉ hôm nay/ngày mai và ngày chưa chốt sổ. */
  async assertCanEdit(user: AuthUser, date: string) {
    if (isAdmin(user)) return;
    if (await this.settings.isClosed(date)) throw new ForbiddenException('Ngày đã chốt sổ, chỉ admin sửa được');
    const today = todayVN();
    if (date !== today && date !== addDays(today, 1)) {
      throw new ForbiddenException('Chỉ được tạo/sửa đơn hôm nay và ngày mai');
    }
  }

  private async buildItems(
    tx: Prisma.TransactionClient,
    items: OrderInput['items'],
    date: string,
    tier: PriceTier,
    keep: Map<number, { unitPrice: number; unitProfit: number }>,
    names: Map<number, { productName: string; unit: string }> = new Map(),
  ) {
    if (!items.length) throw new BadRequestException('Đơn phải có ít nhất một món');
    const ids = [...new Set(items.map((i) => i.productId))];
    // Món đã ghép (xoá mềm) không chọn được; mức giá đã xoá không dùng để tính giá.
    const products = await tx.product.findMany({ where: { id: { in: ids }, deletedAt: null }, include: { prices: { where: { deletedAt: null } } } });
    return items.map((it) => {
      const p = products.find((x) => x.id === it.productId);
      if (!p) throw new BadRequestException(`Món #${it.productId} không tồn tại`);
      if (!(it.qty > 0)) throw new BadRequestException(`Số lượng ${p.name} phải > 0`);
      if (!p.allowDecimal && !Number.isInteger(it.qty)) throw new BadRequestException(`${p.name} không bán số lượng lẻ`);
      let snap = keep.get(p.id);
      if (!snap) {
        const r = resolvePrice(
          p.prices.map((x) => ({ productId: x.productId, tier: x.tier as PriceTier, effectiveFrom: isoDate(x.effectiveFrom)!, price: x.price, profit: x.profit })),
          p.id,
          date,
          tier,
        );
        if (!r) throw new BadRequestException(`${p.name} chưa có giá áp dụng ngày ${formatDate(date)}`);
        snap = { unitPrice: r.price, unitProfit: r.profit };
      }
      const t = lineTotals({ qty: it.qty, ...snap });
      // Món đã có trong đơn giữ tên/đơn vị đã lưu (kể cả khi giá bị lấy lại); món mới lấy theo món hiện tại.
      const name = names.get(p.id) ?? { productName: p.name, unit: p.unit };
      return { productId: p.id, ...name, qty: new Prisma.Decimal(it.qty), ...snap, amount: t.amount, profit: t.profit };
    });
  }

  private checkAdjustment(dto: OrderInput) {
    if (dto.adjustment && !dto.adjustmentReason?.trim()) throw new BadRequestException('Điều chỉnh ± cần ghi lý do');
  }

  async create(dto: OrderInput, user: AuthUser) {
    await this.assertCanEdit(user, dto.date);
    this.checkAdjustment(dto);
    const id = await this.prisma.$transaction(async (tx) => {
      let customer;
      if (dto.customerId) customer = await liveCustomer(tx, dto.customerId);
      else if (dto.newCustomer?.name) {
        const addr = await cleanAddress(this.prisma, dto.newCustomer.locationCode, dto.newCustomer.room);
        customer = await tx.customer.create({ data: { name: dto.newCustomer.name.trim(), phone: dto.newCustomer.phone || null, ...addr } });
      } else throw new BadRequestException('Chọn khách hoặc nhập khách mới');

      const addr = await cleanAddress(
        this.prisma,
        dto.locationCode !== undefined ? dto.locationCode : customer.locationCode,
        dto.room !== undefined ? dto.room : customer.room,
      );
      const items = await this.buildItems(tx, dto.items, dto.date, customer.priceTier as PriceTier, new Map());
      const adjustment = dto.adjustment ?? 0;
      const order = await tx.order.create({
        data: {
          code: await nextOrderCode(tx, dto.date),
          date: toDate(dto.date),
          slotMinutes: dto.slotMinutes ?? null,
          customerId: customer.id,
          ...addr,
          note: dto.note || null,
          adjustment,
          adjustmentReason: dto.adjustmentReason || null,
          pickup: dto.pickup ?? customer.pickup,
          total: items.reduce((s, i) => s + i.amount, 0) + adjustment,
          profit: items.reduce((s, i) => s + i.profit, 0) + adjustment,
          createdById: user.id,
          items: { create: items },
        },
      });
      await this.audit.log(user.id, 'order', order.id, 'create', null, dto, tx);
      return order.id;
    });
    this.changed(dto.date);
    return this.one(id);
  }

  async update(id: number, dto: OrderInput, user: AuthUser) {
    const before = await this.prisma.order.findUnique({ where: { id }, include: { items: true, customer: true } });
    if (!before || before.deletedAt) throw new NotFoundException('Không tìm thấy đơn');
    await this.assertCanEdit(user, isoDate(before.date)!);
    await this.assertCanEdit(user, dto.date);
    if (dto.version == null) throw new BadRequestException('Thiếu version của đơn (tải lại rồi sửa)');
    if (dto.version !== before.version) {
      throw new ConflictException('Đơn vừa được người khác sửa. Tải lại để xem bản mới nhất.');
    }
    this.checkAdjustment(dto);
    await this.prisma.$transaction(async (tx) => {
      const customerId = dto.customerId ?? before.customerId;
      const customer = await liveCustomer(tx, customerId);
      // Giữ đơn giá đã chốt chỉ khi cùng ngày giao và cùng mức giá (đổi sang khách Lẻ↔Sỉ thì lấy lại giá theo mức mới).
      const keepPrices = isoDate(before.date) === dto.date && before.customer.priceTier === customer.priceTier;
      const keep = new Map(
        keepPrices ? before.items.map((i) => [i.productId, { unitPrice: i.unitPrice, unitProfit: i.unitProfit }]) : [],
      );
      const names = new Map(before.items.map((i) => [i.productId, { productName: i.productName, unit: i.unit }]));
      const items = await this.buildItems(tx, dto.items, dto.date, customer.priceTier as PriceTier, keep, names);
      // Trường không gửi lên thì giữ giá trị cũ; gửi null là xoá.
      const keepOr = <T>(v: T | undefined, old: T) => (v === undefined ? old : v);
      const addr = await cleanAddress(this.prisma, keepOr(dto.locationCode, before.locationCode), keepOr(dto.room, before.room));
      const adjustment = keepOr(dto.adjustment, before.adjustment);
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      const res = await tx.order.updateMany({
        where: { id, version: before.version },
        data: {
          date: toDate(dto.date),
          slotMinutes: keepOr(dto.slotMinutes, before.slotMinutes),
          customerId,
          ...addr,
          note: keepOr(dto.note, before.note) || null,
          adjustment,
          adjustmentReason: keepOr(dto.adjustmentReason, before.adjustmentReason) || null,
          pickup: dto.pickup ?? before.pickup,
          total: items.reduce((s, i) => s + i.amount, 0) + adjustment,
          profit: items.reduce((s, i) => s + i.profit, 0) + adjustment,
          version: { increment: 1 },
        },
      });
      if (!res.count) throw new ConflictException('Đơn vừa được người khác sửa. Tải lại để xem bản mới nhất.');
      await tx.orderItem.createMany({ data: items.map((i) => ({ ...i, orderId: id })) });
      await this.audit.log(user.id, 'order', id, 'update', before, dto, tx);
    });
    this.changed(isoDate(before.date)!);
    if (isoDate(before.date) !== dto.date) this.changed(dto.date);
    return this.one(id);
  }

  /** Giao/huỷ/thu tiền: một nơi duy nhất ghi trạng thái thanh toán của đơn. */
  async setStatus(id: number, dto: StatusInput, user: AuthUser) {
    const date = await this.prisma.$transaction((tx) => this.applyStatus(tx, id, dto, user));
    this.changed(date);
    return this.one(id);
  }

  /** Ghi trạng thái một đơn trong transaction `tx`; trả ngày giao để phát realtime sau khi commit. */
  private async applyStatus(tx: Prisma.TransactionClient, id: number, dto: StatusInput, user: AuthUser) {
    const before = await tx.order.findUnique({ where: { id }, include: { stops: { include: { plan: true } } } });
    if (!before || before.deletedAt) throw new NotFoundException('Không tìm thấy đơn');
    if (!isAdmin(user) && !user.roles.includes('entry')) {
      // Người ship: chỉ đơn trong tuyến đã chốt của mình, chỉ giao/thu, không đụng đơn đã huỷ.
      const mine = user.shipperId != null && before.stops.some((s) => s.shipperId === user.shipperId && s.plan.status === 'final');
      if (!mine) throw new ForbiddenException('Không phải đơn của bạn');
      if (dto.deliveryStatus === 'cancelled' || before.deliveryStatus === 'cancelled') throw new ForbiddenException('Đơn đã huỷ, người ship không sửa được');
    }
    if (dto.deliveryStatus === 'cancelled' || (before.deliveryStatus === 'cancelled' && dto.deliveryStatus)) {
      await this.assertCanEdit(user, isoDate(before.date)!);
    }
    const data: Prisma.OrderUpdateInput = { version: { increment: 1 } };
    // Bấm lại trạng thái đã có thì giữ nguyên thời điểm/hình thức cũ (không ghi đè lịch sử thu tiền).
    if (dto.deliveryStatus && dto.deliveryStatus !== before.deliveryStatus) {
      data.deliveryStatus = dto.deliveryStatus;
      data.deliveredAt = dto.deliveryStatus === 'delivered' ? new Date() : null;
    }
    if (dto.paid !== undefined && dto.paid !== before.paid) {
      data.paid = dto.paid;
      if (dto.paid) {
        const today = todayVN();
        const wasOwing =
          debtStatus({ date: isoDate(before.date)!, deliveryStatus: before.deliveryStatus as DeliveryStatus, paid: false, reminderCount: 0 }, today) === 'owing';
        data.paidAt = toDate(today);
        data.paymentMethod = dto.paymentMethod ?? before.paymentMethod ?? 'cash';
        data.paidVia = dto.paidVia ?? (wasOwing ? 'debt' : 'delivery');
      } else {
        data.paidAt = null;
        data.paymentMethod = null;
        data.paidVia = null;
      }
    }
    if (dto.debtNote !== undefined) data.debtNote = dto.debtNote;
    const after = await tx.order.update({ where: { id }, data });
    await this.audit.log(user.id, 'order', id, 'status', pickStatus(before), pickStatus(after), tx);
    return isoDate(before.date)!;
  }

  async remove(id: number, user: AuthUser) {
    if (!isAdmin(user)) throw new ForbiddenException('Chỉ admin xoá đơn');
    const before = await this.prisma.order.findUniqueOrThrow({ where: { id } });
    await this.prisma.order.update({ where: { id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
    await this.prisma.dispatchStop.deleteMany({ where: { orderId: id } });
    await this.audit.log(user.id, 'order', id, 'delete', before, null);
    this.changed(isoDate(before.date)!);
    return { ok: true };
  }

  async duplicate(id: number, date: string, user: AuthUser) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    return this.create(
      {
        date,
        slotMinutes: o.slotMinutes,
        customerId: o.customerId,
        locationCode: o.locationCode,
        room: o.room,
        note: o.note,
        pickup: o.pickup,
        items: o.items.map((i) => ({ productId: i.productId, qty: Number(i.qty) })),
      },
      user,
    );
  }

  // ---- Thu nợ ----

  owingWhere(): Prisma.OrderWhereInput {
    return {
      paid: false,
      deliveryStatus: { not: 'cancelled' },
      OR: [{ deliveryStatus: 'delivered' }, { date: { lt: toDate(todayVN()) } }],
    };
  }

  /** Mặc định chỉ đơn Còn nợ; `include` thêm mọi đơn Đã thu và/hoặc Chưa giao. Đơn huỷ không bao giờ có. */
  async debts(include: { paid?: boolean; notDelivered?: boolean } = {}, customerId?: number) {
    const or: Prisma.OrderWhereInput[] = [this.owingWhere()];
    if (include.paid) or.push({ paid: true });
    if (include.notDelivered) or.push({ paid: false }); // chưa thu = Còn nợ ∪ Chưa giao
    const where: Prisma.OrderWhereInput = { deliveryStatus: { not: 'cancelled' }, OR: or, ...(customerId ? { customerId } : {}) };
    return this.views(where, [{ date: 'asc' }, { id: 'asc' }]);
  }

  async debtSummary(where: Prisma.OrderWhereInput = {}): Promise<DebtSummary> {
    const rows = await this.prisma.order.findMany({
      where: { ...where, deletedAt: null, ...this.owingWhere() },
      select: { total: true, customerId: true, reminderCount: true },
    });
    return {
      totalOwing: rows.reduce((s, r) => s + r.total, 0),
      orders: rows.length,
      customers: new Set(rows.map((r) => r.customerId)).size,
      reminded: rows.filter((r) => r.reminderCount > 0).length,
      reminded3: rows.filter((r) => r.reminderCount >= 3).length,
    };
  }

  async remind(orderIds: number[], delta: number, user: AuthUser, channel?: string, content?: string) {
    const today = toDate(todayVN());
    await this.prisma.$transaction(async (tx) => {
      for (const id of orderIds) {
        const o = await tx.order.findFirst({ where: { id, deletedAt: null } });
        if (!o) throw new NotFoundException('Không tìm thấy đơn');
        if (delta > 0) {
          // Chỉ nhắc đơn Còn nợ, cùng điều kiện với danh sách nợ (#4); bấm nhầm (-1) thì luôn cho bớt.
          if (!(await tx.order.count({ where: { id, ...this.owingWhere() } }))) throw new BadRequestException(`Đơn ${o.code} không còn nợ, không nhắc được`);
          await tx.order.update({
            where: { id },
            data: { reminderCount: { increment: delta }, lastRemindedAt: today, version: { increment: 1 } },
          });
          await tx.debtReminder.createMany({
            data: Array.from({ length: delta }, () => ({ orderId: id, userId: user.id, channel: channel ?? null, content: content ?? null })),
          });
        } else if (o.reminderCount > 0) {
          // Bấm nhầm: giảm 1 và bỏ lần nhắc gần nhất.
          const last = await tx.debtReminder.findFirst({ where: { orderId: id }, orderBy: { id: 'desc' } });
          if (last) await tx.debtReminder.delete({ where: { id: last.id } });
          const prev = await tx.debtReminder.findFirst({ where: { orderId: id }, orderBy: { id: 'desc' } });
          await tx.order.update({
            where: { id },
            data: {
              reminderCount: o.reminderCount - 1,
              lastRemindedAt: o.reminderCount - 1 > 0 ? (prev?.at ? toDate(todayVN(prev.at)) : o.lastRemindedAt) : null,
              version: { increment: 1 },
            },
          });
        }
        await this.audit.log(user.id, 'order', id, delta > 0 ? 'remind' : 'unremind', { reminderCount: o.reminderCount }, { delta }, tx);
      }
    });
    this.events.emit('debts');
    this.events.emit('orders');
    return { ok: true };
  }

  async pay(orderIds: number[], paid: boolean, method: 'cash' | 'transfer' | undefined, user: AuthUser) {
    // Một transaction cho cả lô: một đơn lỗi thì không đơn nào bị ghi (#3).
    const dates = await this.prisma.$transaction(async (tx) => {
      const out: string[] = [];
      for (const id of orderIds) out.push(await this.applyStatus(tx, id, { paid, paymentMethod: method, paidVia: paid ? 'debt' : undefined }, user));
      return out;
    });
    for (const d of new Set(dates)) this.changed(d);
    return { ok: true };
  }

  /** Tin đòi tiền, ví dụ "Chị X ơi, đơn ngày 18/11 và 20/11 tổng 185.000đ ạ"; tự +1 lần nhắc. Chỉ gồm đơn Còn nợ trong các đơn đã chọn. */
  async debtMessage(orderIds: number[], user: AuthUser) {
    const orders = await this.prisma.order.findMany({
      where: { id: { in: orderIds }, deletedAt: null, ...this.owingWhere() },
      include: { customer: true },
      orderBy: { date: 'asc' },
    });
    if (!orders.length) throw new BadRequestException('Không có đơn còn nợ trong các đơn đã chọn');
    if (new Set(orders.map((o) => o.customerId)).size > 1) throw new BadRequestException('Chỉ chọn đơn của một khách cho mỗi tin nhắn');
    orderIds = orders.map((o) => o.id);
    const dates = [...new Set(orders.map((o) => formatDate(isoDate(o.date)!).slice(0, 5)))];
    const dateText = dates.length > 1 ? `${dates.slice(0, -1).join(', ')} và ${dates[dates.length - 1]}` : dates[0];
    const total = orders.reduce((s, o) => s + o.total, 0);
    const text = `${orders[0].customer.name} ơi, đơn ngày ${dateText} tổng ${formatVnd(total)} ạ`;
    await this.remind(orderIds, 1, user, 'copy', text);
    return { text };
  }

  private changed(date: string) {
    this.events.emit('orders', date);
    this.events.emit('debts', date);
  }
}

const pickStatus = (o: { deliveryStatus: string; paid: boolean; paymentMethod: string | null; paidVia: string | null; debtNote: string | null }) => ({
  deliveryStatus: o.deliveryStatus,
  paid: o.paid,
  paymentMethod: o.paymentMethod,
  paidVia: o.paidVia,
  debtNote: o.debtNote,
});
