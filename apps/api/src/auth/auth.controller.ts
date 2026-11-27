import { Body, Controller, Get, HttpCode, Module, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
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

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private prisma: PrismaService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const phone = dto.phone.replace(/\D/g, '');
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || !user.active) throw new UnauthorizedException('Sai số điện thoại hoặc PIN');
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const left = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new UnauthorizedException(`Đăng nhập sai nhiều lần, thử lại sau ${left} phút`);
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
      throw new UnauthorizedException('Sai số điện thoại hoặc PIN');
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
