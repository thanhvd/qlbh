import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Module, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { compare, hash } from 'bcryptjs';
import { IsString, Matches } from 'class-validator';
import { randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser, hashToken, Public, SESSION_COOKIE, SESSION_DAYS } from '../common/auth';
import { PrismaService } from '../common/prisma.service';

export class LoginDto {
  @IsString() phone: string;
  @Matches(/^\d{4,6}$/, { message: 'PIN gồm 4–6 số' }) pin: string;
}

export class ChangePinDto {
  @Matches(/^\d{4,6}$/) oldPin: string;
  @Matches(/^\d{4,6}$/, { message: 'PIN gồm 4–6 số' }) newPin: string;
}

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
export const hashPin = (pin: string) => hash(pin, 10);
const BAD_LOGIN = 'Sai số điện thoại hoặc PIN';
/** Hash bcrypt (cost 10) của một PIN không dùng: so với nó cho các nhánh không có PIN thật để tốn cùng thời gian như PIN sai. */
export const DUMMY_PIN_HASH = '$2b$10$zk.BmZimZiROUQcTQ3dNN.J1VjygXT1R/cJZoW4r4DauZBMTmbwQW';

// ponytail: bộ đếm trong RAM, mất khi restart; chuyển sang DB nếu chạy nhiều instance.
const IP_MAX_FAILS = 20;
const IP_WINDOW_MS = 15 * 60_000;
const ipFails = new Map<string, { count: number; firstAt: number }>();

/** Số phút còn bị chặn (làm tròn lên) nếu IP đã sai đủ ngưỡng trong cửa sổ, ngược lại 0. */
export function ipBlockedMinutes(ip: string, now = Date.now()) {
  const e = ipFails.get(ip);
  if (!e || now - e.firstAt >= IP_WINDOW_MS || e.count < IP_MAX_FAILS) return 0;
  return Math.ceil((e.firstAt + IP_WINDOW_MS - now) / 60_000);
}

/** Đếm một lần sai; cửa sổ cố định tính từ lần sai đầu, hết cửa sổ thì đếm lại từ 1. */
export function recordIpFail(ip: string, now = Date.now()) {
  // Dọn mục hết hạn khi bảng phình to (nhiều IP lạ), không cần timer.
  if (ipFails.size > 10_000) for (const [k, v] of ipFails) if (now - v.firstAt >= IP_WINDOW_MS) ipFails.delete(k);
  const e = ipFails.get(ip);
  if (!e || now - e.firstAt >= IP_WINDOW_MS) ipFails.set(ip, { count: 1, firstAt: now });
  else e.count++;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private prisma: PrismaService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = req.ip ?? '';
    const blocked = ipBlockedMinutes(ip);
    if (blocked) throw new HttpException(`Đăng nhập sai nhiều lần, thử lại sau ${blocked} phút`, HttpStatus.TOO_MANY_REQUESTS);
    const fail = () => {
      recordIpFail(ip);
      // Cùng một thông báo cho SĐT không có, tài khoản tắt/đang khoá, PIN sai → không lộ SĐT có tồn tại (#14).
      return new UnauthorizedException(BAD_LOGIN);
    };
    const phone = dto.phone.replace(/\D/g, '');
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || !user.active || (user.lockedUntil && user.lockedUntil > new Date())) {
      // Vẫn chạy một lần bcrypt để thời gian trả lời giống PIN sai → không dò được SĐT qua độ trễ.
      await compare(dto.pin, DUMMY_PIN_HASH);
      throw fail();
    }
    if (!(await compare(dto.pin, user.pinHash))) {
      // Tăng nguyên tử (chống đoán song song); chỉ reset khi đăng nhập đúng.
      // Mỗi 5 lần sai khoá lâu dần: 15′, 30′, 45′… → đoán PIN 4 số mất hàng tháng.
      const { failedLogins } = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: { increment: 1 } },
      });
      if (failedLogins % MAX_FAILS === 0) {
        const minutes = LOCK_MINUTES * (failedLogins / MAX_FAILS);
        await this.prisma.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(Date.now() + minutes * 60_000) } });
      }
      throw fail();
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await this.prisma.session.create({ data: { id: hashToken(token), userId: user.id, expiresAt } });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      expires: expiresAt,
      path: '/',
    });
    return { ok: true };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await this.prisma.session.deleteMany({ where: { id: hashToken(token) } });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  @Post('pin')
  @HttpCode(200)
  async changePin(@CurrentUser() user: AuthUser, @Body() dto: ChangePinDto, @Req() req: Request) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await compare(dto.oldPin, u.pinHash))) throw new UnauthorizedException('PIN cũ không đúng');
    await this.prisma.user.update({ where: { id: user.id }, data: { pinHash: await hashPin(dto.newPin) } });
    // Đăng xuất các máy khác, giữ phiên hiện tại.
    const current = hashToken(req.cookies?.[SESSION_COOKIE] ?? '');
    await this.prisma.session.deleteMany({ where: { userId: user.id, id: { not: current } } });
    return { ok: true };
  }
}

@Module({ controllers: [AuthController] })
export class AuthModule {}
