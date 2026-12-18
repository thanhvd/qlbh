import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import {
  dispatch,
  DispatchPin,
  DispatchPlanView,
  DispatchSettings,
  DispatchStopView,
  DispatchTrip,
  ShipperSummary,
} from '@qlbh/shared';
import { IsInt, IsObject, IsOptional, Min } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { AuthUser, CurrentUser, isAdmin, Roles } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { PrismaService, toDate } from '../common/prisma.service';
import { ConfigModule, SettingsService } from '../config/config.controller';
import { OrdersModule } from '../orders/orders.controller';
import { OrdersService } from '../orders/orders.service';

export class RunDto {
  /** Ghi đè tham số cho riêng ngày này (ví dụ ngày đông đơn dùng 3 người). */
  @IsOptional() @IsObject() overrides?: Partial<DispatchSettings>;
}

export class MoveDto {
  @IsInt() orderId: number;
  @IsInt() shipperId: number;
  @IsOptional() @IsInt() @Min(1) seq?: number;
}

export class UnpinDto {
  @IsInt() orderId: number;
}

@Injectable()
export class DispatchService {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private audit: AuditService,
    private events: EventsGateway,
  ) {}

  async get(date: string): Promise<(DispatchPlanView & { unplanned: number[] }) | null> {
    const plan = await this.prisma.dispatchPlan.findUnique({ where: { date: toDate(date) }, include: { stops: true } });
    if (!plan) return null;
    const orders = await this.dispatchable(date);
    const planned = new Set(plan.stops.map((s) => s.orderId));
    const auto = plan.stops.filter((s) => s.autoShipperId != null);
    const stops: DispatchStopView[] = plan.stops
      .sort((a, b) => a.trip - b.trip || (a.shipperId ?? 0) - (b.shipperId ?? 0) || a.seq - b.seq)
      .map((s) => ({
        orderId: s.orderId,
        shipperId: s.shipperId,
        autoShipperId: s.autoShipperId,
        trip: s.trip,
        shipperTrip: s.shipperTrip,
        seq: s.seq,
        pinnedSeq: s.pinnedSeq,
        minutes: s.minutes,
        cumulative: s.cumulative,
        eta: s.eta,
        returnAfter: s.returnAfter,
        overCap: s.overCap,
        manual: s.manual,
        label: s.label,
      }));
    return {
      date,
      version: plan.version,
      status: plan.status as 'draft' | 'final',
      settings: plan.settings as unknown as DispatchSettings,
      trips: plan.trips as unknown as DispatchTrip[],
      summary: plan.summary as unknown as ShipperSummary[],
      stops,
      matchRate: auto.length ? auto.filter((s) => s.shipperId === s.autoShipperId).length / auto.length : null,
      unplanned: orders.filter((o) => !planned.has(o.id)).map((o) => o.id),
    };
  }

  /** Đơn cần xếp ship: chưa huỷ, chưa xoá, không "tự lấy". */
  private dispatchable(date: string) {
    return this.prisma.order.findMany({
      where: { date: toDate(date), deletedAt: null, deliveryStatus: { not: 'cancelled' }, pickup: false },
      select: { id: true, slotMinutes: true, locationCode: true, room: true },
    });
  }

  /**
   * Chạy thuật toán và lưu. `pins` giữ người ship; `manualIds` là các đơn người dùng sửa tay.
   * Không truyền pins → giữ các đơn đã sửa tay của lần trước ("Xếp lại").
   */
  async run(date: string, user: AuthUser, opts: { overrides?: Partial<DispatchSettings>; pins?: DispatchPin[]; manualIds?: Set<number> } = {}) {
    const d = toDate(date);
    const [orders, locations, shippers, avail, base, prev] = await Promise.all([
      this.dispatchable(date),
      this.prisma.location.findMany(),
      this.prisma.shipper.findMany({ where: { active: true } }),
      this.prisma.shipperAvailability.findMany({ where: { date: d } }),
      this.settings.dispatchSettings(),
      this.prisma.dispatchPlan.findUnique({ where: { date: d }, include: { stops: true } }),
    ]);
    // "Xếp lại" gửi overrides → tham số chung + ghi đè ngày; kéo-thả → giữ tham số của lần xếp trước.
    const settings = { ...base, ...(opts.overrides ?? (prev?.settings as object) ?? {}) } as DispatchSettings;
    const orderIds = new Set(orders.map((o) => o.id));
    const prevStops = new Map((prev?.stops ?? []).map((s) => [s.orderId, s]));
    const manualIds = opts.manualIds ?? new Set((prev?.stops ?? []).filter((s) => s.manual).map((s) => s.orderId));
    const pins =
      opts.pins ??
      (prev?.stops ?? [])
        .filter((s) => s.manual && s.shipperId != null)
        .map((s) => ({ orderId: s.orderId, shipperId: s.shipperId!, seq: s.pinnedSeq }));

    const result = dispatch({
      orders: orders.map((o) => ({ id: o.id, slotMinutes: o.slotMinutes, location: o.locationCode, room: o.room })),
      locations: locations.map((l) => ({ code: l.code, minutes: l.minutes, far: l.far })),
      shippers: shippers
        .filter((s) => !avail.some((a) => a.shipperId === s.id && a.off))
        .map((s) => {
          const a = avail.find((x) => x.shipperId === s.id);
          return {
            id: s.id,
            name: s.name,
            priority: s.priority,
            acceptBefore: a && (a.acceptBefore != null || a.acceptFrom != null) ? a.acceptBefore : s.acceptBefore,
            acceptFrom: a && (a.acceptBefore != null || a.acceptFrom != null) ? a.acceptFrom : s.acceptFrom,
          };
        }),
      settings,
      pins: pins.filter((p) => orderIds.has(p.orderId)),
    });
    const pinSeq = new Map(pins.map((p) => [p.orderId, p.seq ?? null]));

    await this.prisma.$transaction(async (tx) => {
      const data = {
        settings: settings as unknown as Prisma.InputJsonValue,
        trips: result.trips as unknown as Prisma.InputJsonValue,
        summary: result.summary as unknown as Prisma.InputJsonValue,
      };
      const plan = await tx.dispatchPlan.upsert({
        where: { date: d },
        create: { date: d, ...data, createdById: user.id },
        // Xếp lại toàn bộ → về nháp, phải Chốt & gửi lại; kéo-thả (có pins) giữ trạng thái để người ship thấy ngay.
        update: { ...data, version: { increment: 1 }, ...(opts.pins ? {} : { status: 'draft' }) },
      });
      // "Xếp lại" (không có pins); kéo-thả đã ghi `move` riêng.
      if (!opts.pins) await this.audit.log(user.id, 'dispatch', date, 'run', null, { version: plan.version, settings }, tx);
      await tx.dispatchStop.deleteMany({ where: { planId: plan.id } });
      await tx.dispatchStop.createMany({
        data: result.stops.map((s) => {
          const manual = manualIds.has(s.orderId);
          const old = prevStops.get(s.orderId);
          return {
            planId: plan.id,
            orderId: s.orderId,
            shipperId: s.shipperId,
            // Kết quả tự động: giữ của lần trước nếu đơn đã từng được xếp tự động.
            autoShipperId: (manual || (old && opts.pins)) ? (old?.autoShipperId ?? null) : s.shipperId,
            trip: s.trip,
            shipperTrip: s.shipperTrip,
            seq: s.seq,
            pinnedSeq: manual ? (pinSeq.get(s.orderId) ?? null) : null,
            minutes: s.minutes,
            cumulative: s.cumulative,
            eta: s.eta,
            returnAfter: s.returnAfter,
            overCap: s.overCap,
            manual,
            label: s.label,
          };
        }),
      });
    });
    this.events.emit('dispatch', date);
    this.events.emit('orders', date);
    return this.get(date);
  }

  /** Kéo-thả: đổi người ship / vị trí của một đơn; các đơn khác giữ nguyên người ship. */
  async move(date: string, dto: MoveDto, user: AuthUser) {
    const plan = await this.prisma.dispatchPlan.findUnique({ where: { date: toDate(date) }, include: { stops: true } });
    if (!plan) throw new BadRequestException('Chưa xếp ship ngày này');
    const manualIds = new Set(plan.stops.filter((s) => s.manual).map((s) => s.orderId));
    manualIds.add(dto.orderId);
    const pins: DispatchPin[] = plan.stops
      .filter((s) => s.shipperId != null && s.orderId !== dto.orderId)
      .map((s) => ({ orderId: s.orderId, shipperId: s.shipperId!, seq: s.manual ? s.pinnedSeq : null }));
    pins.push({ orderId: dto.orderId, shipperId: dto.shipperId, seq: dto.seq ?? null });
    await this.audit.log(user.id, 'dispatch', date, 'move', null, dto);
    return this.run(date, user, { pins, manualIds });
  }

  async unpin(date: string, orderId: number, user: AuthUser) {
    const plan = await this.prisma.dispatchPlan.findUniqueOrThrow({ where: { date: toDate(date) } });
    await this.prisma.dispatchStop.updateMany({ where: { planId: plan.id, orderId }, data: { manual: false, pinnedSeq: null } });
    await this.audit.log(user.id, 'dispatch', date, 'unpin', null, { orderId });
    this.events.emit('dispatch', date);
    return this.get(date);
  }

  async finalize(date: string, user: AuthUser) {
    await this.prisma.dispatchPlan.update({ where: { date: toDate(date) }, data: { status: 'final' } });
    await this.audit.log(user.id, 'dispatch', date, 'finalize');
    this.events.emit('dispatch', date);
    return this.get(date);
  }
}

@ApiTags('dispatch')
@Controller('dispatch')
export class DispatchController {
  constructor(
    private svc: DispatchService,
    private orders: OrdersService,
  ) {}

  @Roles('admin', 'entry')
  @Get(':date')
  get(@Param('date') date: string) {
    return this.svc.get(date);
  }

  @Roles('admin')
  @Post(':date/run')
  run(@Param('date') date: string, @Body() dto: RunDto, @CurrentUser() u: AuthUser) {
    return this.svc.run(date, u, { overrides: dto.overrides });
  }

  @Roles('admin')
  @Post(':date/move')
  move(@Param('date') date: string, @Body() dto: MoveDto, @CurrentUser() u: AuthUser) {
    return this.svc.move(date, dto, u);
  }

  @Roles('admin')
  @Post(':date/unpin')
  unpin(@Param('date') date: string, @Body() dto: UnpinDto, @CurrentUser() u: AuthUser) {
    return this.svc.unpin(date, dto.orderId, u);
  }

  @Roles('admin')
  @Post(':date/finalize')
  finalize(@Param('date') date: string, @CurrentUser() u: AuthUser) {
    return this.svc.finalize(date, u);
  }

  /** Tuyến của tôi: chỉ thấy sau khi admin "Chốt & gửi"; admin xem được tuyến của mình bất cứ lúc nào. */
  @Get(':date/mine')
  async mine(@Param('date') date: string, @CurrentUser() u: AuthUser) {
    if (u.shipperId == null) throw new ForbiddenException('Tài khoản chưa gắn với người ship');
    const plan = await this.svc.get(date);
    if (!plan || (plan.status !== 'final' && !isAdmin(u))) return { status: plan?.status ?? null, stops: [] };
    const mine = plan.stops.filter((s) => s.shipperId === u.shipperId);
    const views = await this.orders.views({ id: { in: mine.map((s) => s.orderId) } });
    return {
      status: plan.status,
      trips: plan.trips,
      stops: mine.map((s) => ({ ...s, order: views.find((v) => v.id === s.orderId)! })).filter((s) => s.order),
    };
  }
}

@Module({
  imports: [ConfigModule, OrdersModule],
  controllers: [DispatchController],
  providers: [DispatchService],
})
export class DispatchModule {}
