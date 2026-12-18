import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CustomerType, CustomerView, mostUsedSlot, normalizeLocation, PriceTier } from '@qlbh/shared';
import { Customer, CustomerAddress } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, MinLength, ValidateNested } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService } from '../common/prisma.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class AddressDto {
  @IsOptional() @IsString() locationCode?: string | null;
  @IsOptional() @IsString() room?: string | null;
}

export class CustomerDto {
  @trim() @IsString() @MinLength(1) name: string;
  @IsOptional() @IsArray() @IsString({ each: true }) aliases?: string[];
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsIn(['resident', 'company', 'shop', 'other']) type?: CustomerType;
  @IsOptional() @IsString() locationCode?: string | null;
  @IsOptional() @IsString() room?: string | null;
  @IsOptional() @IsIn(['retail', 'wholesale']) priceTier?: PriceTier;
  @IsOptional() @IsBoolean() pickup?: boolean;
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsBoolean() archived?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => AddressDto) addresses?: AddressDto[];
}

export class UpdateCustomerDto implements Partial<CustomerDto> {
  @IsOptional() @trim() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) aliases?: string[];
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsIn(['resident', 'company', 'shop', 'other']) type?: CustomerType;
  @IsOptional() @IsString() locationCode?: string | null;
  @IsOptional() @IsString() room?: string | null;
  @IsOptional() @IsIn(['retail', 'wholesale']) priceTier?: PriceTier;
  @IsOptional() @IsBoolean() pickup?: boolean;
  @IsOptional() @IsString() note?: string | null;
  @IsOptional() @IsBoolean() archived?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => AddressDto) addresses?: AddressDto[];
}

export class MergeCustomersDto {
  @IsInt() keepId: number;
  @IsInt() mergeId: number;
}

type Addr = { locationCode: string | null; room: string | null };
const addrKey = (a: Addr) => `${a.locationCode ?? ''}|${a.room ?? ''}`;
/** Bỏ địa chỉ trùng nhau hoặc trùng địa chỉ mặc định `def`. */
const dedupe = <T extends Addr>(def: Addr, list: T[]) => {
  const seen = new Set([addrKey(def)]);
  return list.filter((a) => !seen.has(addrKey(a)) && !!seen.add(addrKey(a)));
};

export const customerView = (c: Customer & { addresses?: CustomerAddress[] }, defaultSlot: number | null = null): CustomerView => ({
  id: c.id,
  name: c.name,
  aliases: c.aliases,
  phone: c.phone,
  type: c.type as CustomerType,
  locationCode: c.locationCode,
  room: c.room,
  addresses: (c.addresses ?? []).map((a) => ({ id: a.id, locationCode: a.locationCode, room: a.room })),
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

/** Chuẩn hoá danh sách địa chỉ phụ: mỗi địa chỉ phải có tòa; bỏ trùng (kể cả với địa chỉ mặc định). */
async function cleanAddresses(prisma: PrismaService, list: AddressDto[], def: Addr) {
  const out: { locationCode: string; room: string | null }[] = [];
  for (const a of list) {
    const c = await cleanAddress(prisma, a.locationCode, a.room);
    if (!c.locationCode) throw new BadRequestException('Địa chỉ phụ cần có tòa');
    out.push({ locationCode: c.locationCode, room: c.room });
  }
  return dedupe(def, out);
}

/** Ca hay dùng của từng khách, tính từ đơn chưa xoá, chưa huỷ, có ca. */
export async function usualSlots(prisma: PrismaService, customerId?: number) {
  const groups = await prisma.order.groupBy({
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

const ADDRESSES = { addresses: { orderBy: { id: 'asc' as const } } };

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
      // Khách đã bị gộp (xoá mềm) không bao giờ hiện, kể cả ?all=1.
      where: { deletedAt: null, ...(all === '1' ? {} : { archived: false }) },
      orderBy: { name: 'asc' },
      include: ADDRESSES,
    });
    const slots = await usualSlots(this.prisma);
    return rows.map((c) => customerView(c, slots.get(c.id) ?? null));
  }


  @Post()
  async create(@Body() dto: CustomerDto, @CurrentUser() u: AuthUser) {
    const { addresses, ...data } = dto;
    const addr = await cleanAddress(this.prisma, dto.locationCode, dto.room);
    const extra = await cleanAddresses(this.prisma, addresses ?? [], addr);
    const c = await this.prisma.customer.create({
      data: { ...data, ...addr, aliases: dto.aliases ?? [], addresses: { create: extra } },
      include: ADDRESSES,
    });
    await this.audit.log(u.id, 'customer', c.id, 'create', null, c);
    this.events.emit('config');
    return customerView(c);
  }

  @Patch(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomerDto, @CurrentUser() u: AuthUser) {
    const { addresses, ...data } = dto;
    const before = await this.live(id);
    const addr =
      dto.locationCode !== undefined || dto.room !== undefined
        ? await cleanAddress(this.prisma, dto.locationCode !== undefined ? dto.locationCode : before.locationCode, dto.room !== undefined ? dto.room : before.room)
        : {};
    const extra = addresses && (await cleanAddresses(this.prisma, addresses, { ...before, ...addr }));
    const c = await this.prisma.customer.update({
      where: { id },
      data: { ...data, ...addr, ...(extra ? { addresses: { deleteMany: {}, create: extra } } : {}) },
      include: ADDRESSES,
    });
    await this.audit.log(u.id, 'customer', id, 'update', before, c);
    this.events.emit('config');
    return customerView(c, (await usualSlots(this.prisma, id)).get(id) ?? null);
  }

  private async live(id: number) {
    const c = await this.prisma.customer.findFirst({ where: { id, deletedAt: null }, include: ADDRESSES });
    if (!c) throw new NotFoundException('Không tìm thấy khách');
    return c;
  }

  /** Đơn gần nhất để "Lặp lại đơn". */
  @Get(':id/last-order')
  async lastOrder(@Param('id', ParseIntPipe) id: number) {
    await this.live(id);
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

  /**
   * Ghép khách trùng: đơn chuyển sang khách giữ lại, tên cũ thành alias, địa chỉ (mặc định + phụ) của khách bị gộp
   * thành địa chỉ phụ của khách giữ lại (bỏ trùng), ghi chú khác thì nối thêm; khách bị gộp bị xoá mềm.
   */
  @Roles('admin')
  @Post('merge')
  async merge(@Body() dto: MergeCustomersDto, @CurrentUser() u: AuthUser) {
    if (dto.keepId === dto.mergeId) throw new BadRequestException('Chọn hai khách khác nhau');
    const [keep, merged] = await Promise.all([this.live(dto.keepId), this.live(dto.mergeId)]);
    const aliases = [...new Set([...keep.aliases, merged.name, ...merged.aliases])].filter((a) => a !== keep.name);
    const keepHasDefault = !!(keep.locationCode || keep.room);
    // Khách giữ lại chưa có địa chỉ mặc định → lấy địa chỉ mặc định của khách bị gộp (như SĐT).
    const def = keepHasDefault ? keep : merged;
    const moved = dedupe(def, [
      ...keep.addresses,
      ...(keepHasDefault && merged.locationCode ? [{ locationCode: merged.locationCode, room: merged.room }] : []),
      ...merged.addresses,
    ]).filter((a) => !keep.addresses.includes(a as CustomerAddress));
    const note = merged.note && merged.note !== keep.note ? [keep.note, merged.note].filter(Boolean).join('; ') : keep.note;
    await this.prisma.$transaction(async (tx) => {
      const orderIds = (await tx.order.findMany({ where: { customerId: merged.id }, select: { id: true }, orderBy: { id: 'asc' } })).map((o) => o.id);
      await tx.order.updateMany({ where: { customerId: merged.id }, data: { customerId: keep.id } });
      await tx.customer.update({
        where: { id: keep.id },
        data: {
          aliases,
          phone: keep.phone ?? merged.phone,
          note,
          ...(keepHasDefault ? {} : { locationCode: merged.locationCode, room: merged.room }),
          addresses: { create: moved.map((a) => ({ locationCode: a.locationCode!, room: a.room })) },
        },
      });
      // Xoá mềm: giữ bản ghi khách bị gộp để tra lại theo nhật ký. Hai lần ghép cùng lúc → lần sau 404.
      const gone = await tx.customer.updateMany({ where: { id: merged.id, deletedAt: null }, data: { deletedAt: new Date() } });
      if (!gone.count) throw new NotFoundException('Không tìm thấy khách');
      await this.audit.log(u.id, 'customer', merged.id, 'merge', merged, { keepId: keep.id, orderIds }, tx);
    });
    this.events.emit('config');
    this.events.emit('orders');
    return { ok: true };
  }
}

@Module({ controllers: [CustomersController] })
export class CustomersModule {}
