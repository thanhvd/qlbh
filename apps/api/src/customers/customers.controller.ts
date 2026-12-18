import { BadRequestException, Body, Controller, Get, Module, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CustomerType, CustomerView, mostUsedSlot, normalizeLocation, PriceTier } from '@qlbh/shared';
import { Customer } from '@prisma/client';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, MinLength } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService } from '../common/prisma.service';

export class CustomerDto {
  @IsString() @MinLength(1) name: string;
  @IsOptional() @IsArray() @IsString({ each: true }) aliases?: string[];
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsIn(['resident', 'company', 'shop', 'other']) type?: CustomerType;
  @IsOptional() @IsString() locationCode?: string | null;
  @IsOptional() @IsString() room?: string | null;
  @IsOptional() @IsIn(['retail', 'wholesale']) priceTier?: PriceTier;
  @IsOptional() @IsBoolean() pickup?: boolean;
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class UpdateCustomerDto implements Partial<CustomerDto> {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) aliases?: string[];
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsIn(['resident', 'company', 'shop', 'other']) type?: CustomerType;
  @IsOptional() @IsString() locationCode?: string | null;
  @IsOptional() @IsString() room?: string | null;
  @IsOptional() @IsIn(['retail', 'wholesale']) priceTier?: PriceTier;
  @IsOptional() @IsBoolean() pickup?: boolean;
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class MergeCustomersDto {
  @IsInt() keepId: number;
  @IsInt() mergeId: number;
}

export const customerView = (c: Customer, defaultSlot: number | null = null): CustomerView => ({
  id: c.id,
  name: c.name,
  aliases: c.aliases,
  phone: c.phone,
  type: c.type as CustomerType,
  locationCode: c.locationCode,
  room: c.room,
  priceTier: c.priceTier as PriceTier,
  defaultSlot,
  pickup: c.pickup,
  note: c.note,
  archived: c.archived,
});

/** Chuẩn hoá tòa/phòng: tòa viết chuẩn và phải có trong danh sách; phòng không chứa tên tòa. */
export async function cleanAddress(prisma: PrismaService, loc?: string | null, room?: string | null) {
  const code = loc ? normalizeLocation(loc) : null;
  if (code && !(await prisma.location.findUnique({ where: { code } }))) {
    throw new BadRequestException(`Tòa/điểm giao "${code}" chưa có trong danh sách`);
  }
  const r = room?.trim().toUpperCase() || null;
  if (r && /H\d/.test(r)) throw new BadRequestException('Phòng không được chứa tên tòa (ví dụ 2404h2 → tòa H2, phòng 2404)');
  return { locationCode: code, room: r };
}

@ApiTags('customers')
@Roles('admin', 'entry')
@Controller('customers')
export class CustomersController {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsGateway,
  ) {}

  /** Toàn bộ khách (vài trăm dòng) — web tìm không dấu ngay trên máy. */
  @Get()
  async list(@Query('all') all?: string): Promise<CustomerView[]> {
    const rows = await this.prisma.customer.findMany({
      where: all === '1' ? {} : { archived: false },
      orderBy: { name: 'asc' },
    });
    const slots = await this.usualSlots();
    return rows.map((c) => customerView(c, slots.get(c.id) ?? null));
  }

  /** Ca hay dùng của từng khách, tính từ đơn chưa xoá, chưa huỷ, có ca. */
  private async usualSlots(customerId?: number) {
    const groups = await this.prisma.order.groupBy({
      by: ['customerId', 'slotMinutes'],
      where: { deletedAt: null, deliveryStatus: { not: 'cancelled' }, slotMinutes: { not: null }, ...(customerId ? { customerId } : {}) },
      _count: { _all: true },
      _max: { date: true },
    });
    const by = new Map<number, { slotMinutes: number; count: number; lastDate: string }[]>();
    for (const g of groups) {
      by.set(g.customerId, [...(by.get(g.customerId) ?? []), { slotMinutes: g.slotMinutes!, count: g._count._all, lastDate: isoDate(g._max.date)! }]);
    }
    return new Map([...by].map(([id, rows]) => [id, mostUsedSlot(rows)]));
  }

  @Post()
  async create(@Body() dto: CustomerDto, @CurrentUser() u: AuthUser) {
    const addr = await cleanAddress(this.prisma, dto.locationCode, dto.room);
    const c = await this.prisma.customer.create({ data: { ...dto, ...addr, aliases: dto.aliases ?? [] } });
    await this.audit.log(u.id, 'customer', c.id, 'create', null, c);
    this.events.emit('config');
    return customerView(c);
  }

  @Patch(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomerDto, @CurrentUser() u: AuthUser) {
    const before = await this.prisma.customer.findUniqueOrThrow({ where: { id } });
    const addr =
      dto.locationCode !== undefined || dto.room !== undefined
        ? await cleanAddress(this.prisma, dto.locationCode !== undefined ? dto.locationCode : before.locationCode, dto.room !== undefined ? dto.room : before.room)
        : {};
    const c = await this.prisma.customer.update({ where: { id }, data: { ...dto, ...addr } });
    await this.audit.log(u.id, 'customer', id, 'update', before, c);
    this.events.emit('config');
    return customerView(c, (await this.usualSlots(id)).get(id) ?? null);
  }

  /** Đơn gần nhất để "Lặp lại đơn". */
  @Get(':id/last-order')
  async lastOrder(@Param('id', ParseIntPipe) id: number) {
    const o = await this.prisma.order.findFirst({
      where: { customerId: id, deletedAt: null, deliveryStatus: { not: 'cancelled' } },
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: { items: true },
    });
    if (!o) return null;
    return {
      slotMinutes: o.slotMinutes,
      locationCode: o.locationCode,
      room: o.room,
      note: o.note,
      items: o.items.map((i) => ({ productId: i.productId, qty: Number(i.qty) })),
    };
  }

  /** Ghép khách trùng: đơn chuyển sang khách giữ lại, tên cũ thành alias. */
  @Roles('admin')
  @Post('merge')
  async merge(@Body() dto: MergeCustomersDto, @CurrentUser() u: AuthUser) {
    if (dto.keepId === dto.mergeId) throw new BadRequestException('Chọn hai khách khác nhau');
    const [keep, merged] = await Promise.all([
      this.prisma.customer.findUniqueOrThrow({ where: { id: dto.keepId } }),
      this.prisma.customer.findUniqueOrThrow({ where: { id: dto.mergeId } }),
    ]);
    const aliases = [...new Set([...keep.aliases, merged.name, ...merged.aliases])].filter((a) => a !== keep.name);
    await this.prisma.$transaction([
      this.prisma.order.updateMany({ where: { customerId: merged.id }, data: { customerId: keep.id } }),
      this.prisma.customer.update({
        where: { id: keep.id },
        data: { aliases, phone: keep.phone ?? merged.phone },
      }),
      this.prisma.customer.delete({ where: { id: merged.id } }),
    ]);
    await this.audit.log(u.id, 'customer', merged.id, 'merge', merged, { keepId: keep.id });
    this.events.emit('config');
    this.events.emit('orders');
    return { ok: true };
  }
}

@Module({ controllers: [CustomersController] })
export class CustomersModule {}
