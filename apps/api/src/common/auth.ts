import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@qlbh/shared';
import { createHash } from 'crypto';
import { PrismaService } from './prisma.service';

export interface AuthUser {
  id: number;
  name: string;
  phone: string;
  roles: Role[];
  shipperId: number | null;
}

export const SESSION_COOKIE = 'sid';
export const SESSION_DAYS = 30;
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user);
export const isAdmin = (u?: AuthUser) => !!u?.roles.includes('admin');

/** Đọc phiên từ cookie. Dùng chung cho HTTP guard và WebSocket. */
export async function userFromCookie(prisma: PrismaService, cookieHeader: string | undefined): Promise<AuthUser | null> {
  const token = cookieHeader
    ?.split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === SESSION_COOKIE)?.[1];
  if (!token) return null;
  let raw: string;
  try {
    raw = decodeURIComponent(token);
  } catch {
    return null; // cookie hỏng → coi như chưa đăng nhập
  }
  const s = await prisma.session.findUnique({
    where: { id: hashToken(raw) },
    include: { user: { include: { shipper: true } } },
  });
  if (!s || s.expiresAt < new Date() || !s.user.active) return null;
  return {
    id: s.user.id,
    name: s.user.name,
    phone: s.user.phone,
    roles: s.user.roles as Role[],
    shipperId: s.user.shipper?.id ?? null,
  };
}

/** Guard toàn cục: mọi route cần đăng nhập trừ @Public; @Roles giới hạn vai trò (admin luôn qua). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;
    const req = ctx.switchToHttp().getRequest();
    const user = await userFromCookie(this.prisma, req.headers.cookie);
    if (!user) throw new UnauthorizedException('Chưa đăng nhập');
    req.user = user;
    const roles = this.reflector.getAllAndOverride<Role[]>('roles', targets);
    if (roles?.length && !isAdmin(user) && !roles.some((r) => user.roles.includes(r))) {
      throw new ForbiddenException('Không có quyền');
    }
    return true;
  }
}
