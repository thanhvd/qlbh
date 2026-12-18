import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Injectable,
  Module,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BankAccount, DEFAULT_DISPATCH_SETTINGS, DispatchSettings, normalizeLocation, Role, shortLabelOf, todayVN, UserView, vietQrPayload } from '@qlbh/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { hashPin } from '../auth/auth.controller';
import { AuditService } from '../common/audit.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';
import QRCode from 'qrcode';

export class LocationDto {
  @IsString() @MinLength(1) code: string;
  @IsOptional() @IsString() name?: string;
  @IsInt() @Min(1) minutes: number;
  @IsBoolean() far: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
}

export class SlotDto {
  @IsInt() @Min(0) minutes: number;
  @IsOptional() @IsBoolean() evening?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ShipperDto {
  @IsOptional() @IsInt() id?: number;
  @IsString() @MinLength(1) name: string;
  @IsInt() priority: number;
  @IsOptional() @IsInt() acceptBefore?: number | null;
  @IsOptional() @IsInt() acceptFrom?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @IsInt() userId?: number | null;
  @IsOptional() @IsString() shortLabel?: string | null;
}

export class ShopDto {
  @IsString() name: string;
}

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class BankDto implements BankAccount {
  @trim() @Matches(/^\d{6}$/, { message: 'BIN ngân hàng gồm 6 số' }) bin: string;
  @trim() @IsString() @MinLength(1, { message: 'Thiếu tên ngân hàng' }) bankName: string;
  @trim() @Matches(/^\d{1,19}$/, { message: 'Số tài khoản 1–19 chữ số' }) accountNo: string;
  @trim() @IsString() @MinLength(1, { message: 'Thiếu tên chủ tài khoản' }) accountName: string;
}

export class AvailabilityDto {
  @IsBoolean() off: boolean;
  @IsOptional() @IsInt() acceptBefore?: number | null;
  @IsOptional() @IsInt() acceptFrom?: number | null;
}

export class UserDto {
  @IsOptional() @IsInt() id?: number;
  @IsString() @MinLength(1) name: string;
  @Matches(/^\d{9,11}$/, { message: 'SĐT 9–11 số' }) phone: string;
  @IsOptional() @Matches(/^\d{4,6}$/, { message: 'PIN gồm 4–6 số' }) pin?: string;
  @IsArray() @ArrayNotEmpty() @IsIn(['admin', 'entry', 'shipper'], { each: true }) roles: Role[];
  @IsOptional() @IsBoolean() active?: boolean;
}

export class DispatchSettingsDto implements DispatchSettings {
  @IsInt() @Min(0) mergeWindow: number;
  @IsInt() @Min(0) sameBuildingDiscount: number;
  @IsInt() @Min(0) minMinutes: number;
  @IsInt() @Min(0) returnHome: number;
  @IsInt() @Min(1) defaultMinutes: number;
  @IsInt() @Min(1) maxPerTrip: number;
  @IsInt() @Min(1) maxConcurrent: number;
}

class LocationsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => LocationDto) items: LocationDto[];
}
class SlotsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => SlotDto) items: SlotDto[];
}

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async dispatchSettings(): Promise<DispatchSettings> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'dispatch' } });
    return { ...DEFAULT_DISPATCH_SETTINGS, ...((s?.value as object) ?? {}) };
  }

  /** Tên shop in ở dòng "FB Shop: …" của bill; chưa lưu = "". */
  async shopName(): Promise<string> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'shop' } });
    return (s?.value as { name?: string } | null)?.name ?? '';
  }

  /** Tài khoản nhận chuyển khoản (in QR trên bill); chưa lưu = null. */
  async bank(): Promise<BankAccount | null> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'bank' } });
    return (s?.value as BankAccount | null) ?? null;
  }

  async isClosed(date: string) {
    return !!(await this.prisma.closedDay.findUnique({ where: { date: toDate(date) } }));
  }
}

@ApiTags('config')
@Controller('config')
export class ConfigController {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private audit: AuditService,
    private events: EventsGateway,
  ) {}

  /** Mọi cấu hình cần cho màn hình nhập đơn/xếp ship trong một lần gọi. */
  @Get()
  async all(@Query('date') date?: string) {
    const d = date || todayVN();
    const [locations, slots, shippers, off, dispatch] = await Promise.all([
      this.prisma.location.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] }),
      this.prisma.deliverySlot.findMany({ orderBy: { minutes: 'asc' } }),
      this.prisma.shipper.findMany({ orderBy: { priority: 'asc' } }),
      this.prisma.shipperAvailability.findMany({ where: { date: toDate(d) } }),
      this.settings.dispatchSettings(),
    ]);
    return {
      locations,
      slots,
      shippers: shippers.map((s) => ({ ...s, offToday: off.some((a) => a.shipperId === s.id && a.off) })),
      availability: off.map((a) => ({ ...a, date: isoDate(a.date) })),
      dispatch,
    };
  }

  @Roles('admin')
  @Put('locations')
  async putLocations(@Body() dto: LocationsDto, @CurrentUser() u: AuthUser) {
    for (const l of dto.items) {
      const code = normalizeLocation(l.code);
      const data = { name: l.name ?? '', minutes: l.minutes, far: l.far, sortOrder: l.sortOrder ?? 0 };
      await this.prisma.location.upsert({ where: { code }, create: { code, ...data }, update: data });
    }
    await this.audit.log(u.id, 'location', '*', 'put', null, dto.items);
    this.events.emit('config');
    return this.prisma.location.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] });
  }

  @Roles('admin')
  @Delete('locations/:code')
  async deleteLocation(@Param('code') raw: string, @CurrentUser() u: AuthUser) {
    const code = normalizeLocation(raw);
    const used = await this.prisma.order.count({ where: { locationCode: code } });
    if (used) throw new BadRequestException(`Tòa ${code} đã có ${used} đơn, không xoá được`);
    const before = await this.prisma.location.delete({ where: { code } });
    await this.audit.log(u.id, 'location', code, 'delete', before, null);
    this.events.emit('config');
    return { ok: true };
  }

  @Roles('admin')
  @Put('slots')
  async putSlots(@Body() dto: SlotsDto, @CurrentUser() u: AuthUser) {
    await this.prisma.$transaction([
      this.prisma.deliverySlot.deleteMany({ where: { minutes: { notIn: dto.items.map((s) => s.minutes) } } }),
      ...dto.items.map((s) =>
        this.prisma.deliverySlot.upsert({
          where: { minutes: s.minutes },
          create: { minutes: s.minutes, evening: s.evening ?? s.minutes >= 15 * 60, active: s.active ?? true },
          update: { evening: s.evening ?? s.minutes >= 15 * 60, active: s.active ?? true },
        }),
      ),
    ]);
    await this.audit.log(u.id, 'slot', '*', 'put', null, dto.items);
    this.events.emit('config');
    return this.prisma.deliverySlot.findMany({ orderBy: { minutes: 'asc' } });
  }

  @Roles('admin')
  @Post('shippers')
  async saveShipper(@Body() dto: ShipperDto, @CurrentUser() u: AuthUser) {
    const { id, ...data } = dto;
    data.shortLabel = data.shortLabel?.trim() || null;
    if (data.active ?? true) {
      const label = shortLabelOf(data);
      const clash = (await this.prisma.shipper.findMany({ where: { active: true, id: id ? { not: id } : undefined } })).find((x) => shortLabelOf(x) === label);
      if (clash) throw new BadRequestException(`Nhãn in bill "${label}" trùng với người ship ${clash.name} — nhập nhãn viết tắt riêng`);
    }
    const s = id
      ? await this.prisma.shipper.update({ where: { id }, data })
      : await this.prisma.shipper.create({ data: { ...data, active: data.active ?? true } });
    await this.audit.log(u.id, 'shipper', s.id, id ? 'update' : 'create', null, s);
    this.events.emit('config');
    return s;
  }

  /** Nghỉ đột xuất / khung giờ riêng theo ngày. */
  @Roles('admin')
  @Put('shippers/:id/availability/:date')
  async setAvailability(
    @Param('id', ParseIntPipe) id: number,
    @Param('date') date: string,
    @Body() dto: AvailabilityDto,
    @CurrentUser() u: AuthUser,
  ) {
    const key = { shipperId_date: { shipperId: id, date: toDate(date) } };
    if (!dto.off && dto.acceptBefore == null && dto.acceptFrom == null) {
      await this.prisma.shipperAvailability.deleteMany({ where: { shipperId: id, date: toDate(date) } });
    } else {
      const data = { off: dto.off, acceptBefore: dto.acceptBefore ?? null, acceptFrom: dto.acceptFrom ?? null };
      await this.prisma.shipperAvailability.upsert({
        where: key,
        create: { shipperId: id, date: toDate(date), ...data },
        update: data,
      });
    }
    await this.audit.log(u.id, 'shipperAvailability', `${id}|${date}`, 'put', null, dto);
    this.events.emit('config', date);
    return { ok: true };
  }

  @Roles('admin')
  @Put('dispatch')
  async putDispatch(@Body() dto: DispatchSettingsDto, @CurrentUser() u: AuthUser) {
    const before = await this.settings.dispatchSettings();
    const value = { ...dto };
    await this.prisma.setting.upsert({ where: { key: 'dispatch' }, create: { key: 'dispatch', value }, update: { value } });
    await this.audit.log(u.id, 'setting', 'dispatch', 'update', before, value);
    this.events.emit('config');
    return value;
  }

  @Roles('admin')
  @Get('shop')
  async shop() {
    return { name: await this.settings.shopName() };
  }

  @Roles('admin')
  @Put('shop')
  async putShop(@Body() dto: ShopDto, @CurrentUser() u: AuthUser) {
    const value = { name: dto.name.trim() };
    if (value.name.length > 60) throw new BadRequestException('Tên shop tối đa 60 ký tự');
    const before = await this.settings.shopName();
    await this.prisma.setting.upsert({ where: { key: 'shop' }, create: { key: 'shop', value }, update: { value } });
    await this.audit.log(u.id, 'setting', 'shop', 'update', { name: before }, value);
    return value;
  }

  @Roles('admin')
  @Get('bank')
  bank() {
    return this.settings.bank();
  }

  @Roles('admin')
  @Put('bank')
  async putBank(@Body() dto: BankDto, @CurrentUser() u: AuthUser) {
    const value = { bin: dto.bin, bankName: dto.bankName, accountNo: dto.accountNo, accountName: dto.accountName };
    const before = await this.settings.bank();
    await this.prisma.setting.upsert({ where: { key: 'bank' }, create: { key: 'bank', value }, update: { value } });
    await this.audit.log(u.id, 'setting', 'bank', 'update', before, value);
    this.events.emit('config');
    return value;
  }

  /** QR tĩnh của tài khoản đã lưu, để admin quét thử ở màn Cài đặt. */
  @Roles('admin')
  @Get('bank/qr.svg')
  @Header('Content-Type', 'image/svg+xml')
  @Header('Cache-Control', 'no-store')
  async bankQr() {
    const bank = await this.settings.bank();
    if (!bank) throw new BadRequestException('Chưa lưu tài khoản nhận chuyển khoản');
    return QRCode.toString(vietQrPayload(bank), { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });
  }

  @Roles('admin')
  @Get('users')
  async users(): Promise<UserView[]> {
    const users = await this.prisma.user.findMany({ orderBy: { id: 'asc' } });
    return users.map((x) => ({ id: x.id, name: x.name, phone: x.phone, roles: x.roles as Role[], active: x.active }));
  }

  @Roles('admin')
  @Post('users')
  async saveUser(@Body() dto: UserDto, @CurrentUser() u: AuthUser) {
    const data = { name: dto.name, phone: dto.phone, roles: dto.roles, active: dto.active ?? true };
    if (!dto.id && !dto.pin) throw new BadRequestException('Cần PIN cho người dùng mới');
    const pinHash = dto.pin ? await hashPin(dto.pin) : undefined;
    // Đặt PIN mới = mở khoá tài khoản (#5): xoá bộ đếm sai/thời điểm khoá.
    const unlock = pinHash ? { pinHash, failedLogins: 0, lockedUntil: null } : {};
    const user = dto.id
      ? await this.prisma.user.update({ where: { id: dto.id }, data: { ...data, ...unlock } })
      : await this.prisma.user.create({ data: { ...data, pinHash: pinHash! } });
    // Tắt tài khoản hoặc đổi PIN → đăng xuất mọi máy của người đó.
    if (!user.active || (dto.id && pinHash)) await this.prisma.session.deleteMany({ where: { userId: user.id } });
    await this.audit.log(u.id, 'user', user.id, dto.id ? 'update' : 'create', null, data);
    this.events.emit('config');
    return { id: user.id };
  }

  @Get('closed-days')
  async closedDays() {
    const rows = await this.prisma.closedDay.findMany({ orderBy: { date: 'desc' }, take: 60 });
    return rows.map((r) => isoDate(r.date));
  }

  /** Chốt sổ: sau đó chỉ admin sửa được đơn của ngày này. */
  @Roles('admin')
  @Post('closed-days/:date')
  async close(@Param('date') date: string, @CurrentUser() u: AuthUser) {
    await this.prisma.closedDay.upsert({ where: { date: toDate(date) }, create: { date: toDate(date), closedById: u.id }, update: {} });
    await this.audit.log(u.id, 'closedDay', date, 'close');
    this.events.emit('orders', date);
    return { ok: true };
  }

  @Roles('admin')
  @Delete('closed-days/:date')
  async reopen(@Param('date') date: string, @CurrentUser() u: AuthUser) {
    await this.prisma.closedDay.deleteMany({ where: { date: toDate(date) } });
    await this.audit.log(u.id, 'closedDay', date, 'reopen');
    this.events.emit('orders', date);
    return { ok: true };
  }

  @Roles('admin')
  @Get('audit')
  audit_(@Query('entity') entity?: string, @Query('entityId') entityId?: string) {
    return this.prisma.auditLog.findMany({
      where: { ...(entity ? { entity } : {}), ...(entityId ? { entityId } : {}) },
      orderBy: { at: 'desc' },
      take: 200,
    });
  }
}

@Module({ controllers: [ConfigController], providers: [SettingsService], exports: [SettingsService] })
export class ConfigModule {}
