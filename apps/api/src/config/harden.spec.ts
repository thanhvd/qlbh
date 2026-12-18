// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuthController, hashPin } from '../auth/auth.controller';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { DispatchService } from '../dispatch/dispatch.controller';
import { ConfigController, SettingsService } from './config.controller';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const admin: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('đăng nhập, người dùng, tòa, xếp lại (#5, #14, #22, #23, #24, DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const emit = jest.fn();
  const settings = new SettingsService(prisma);
  const config = new ConfigController(prisma, settings, audit, { emit } as never);
  const auth = new AuthController(prisma);
  const PHONE = '0999000137';
  const LOC = 'ZHARDEN X';
  const DAY = '2098-01-01';
  const login = (phone: string, pin: string) =>
    auth.login({ phone, pin }, { ip: 'zharden-ip' } as never, { cookie() {} } as never);
  const lastAudit = (entity: string, entityId: string) =>
    prisma.auditLog.findFirst({ where: { entity, entityId }, orderBy: { id: 'desc' } });

  const cleanup = async () => {
    await prisma.user.deleteMany({ where: { phone: PHONE } });
    await prisma.location.deleteMany({ where: { code: LOC } });
    await prisma.dispatchPlan.deleteMany({ where: { date: new Date(DAY) } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('khoá không lộ SĐT; admin đặt PIN mới thì mở khoá và đăng xuất mọi máy; lưu người dùng phát config', async () => {
    const u = await prisma.user.create({ data: { name: 'Zharden user', phone: PHONE, pinHash: await hashPin('1234'), roles: ['entry'] } });
    const msg = 'Sai số điện thoại hoặc PIN';
    await expect(login('0999000999', '1234')).rejects.toThrow(msg);
    await expect(login(PHONE, '9999')).rejects.toThrow(msg);
    await prisma.user.update({ where: { id: u.id }, data: { failedLogins: 5, lockedUntil: new Date(Date.now() + 15 * 60_000) } });
    await expect(login(PHONE, '1234')).rejects.toThrow(msg);

    await prisma.session.create({ data: { id: 'zharden-session', userId: u.id, expiresAt: new Date(Date.now() + 86_400_000) } });
    emit.mockClear();
    await config.saveUser({ id: u.id, name: 'Zharden user', phone: PHONE, roles: ['entry'], pin: '5678' }, admin);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect([after.failedLogins, after.lockedUntil]).toEqual([0, null]);
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);
    expect(emit).toHaveBeenCalledWith('config');
    await expect(login(PHONE, '5678')).resolves.toEqual({ ok: true });

    // Sửa không đổi PIN thì giữ phiên.
    await config.saveUser({ id: u.id, name: 'Zharden user 2', phone: PHONE, roles: ['entry'] }, admin);
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(1);
  });

  it('xoá tòa chuẩn hoá mã như PUT và ghi nhật ký', async () => {
    await prisma.location.create({ data: { code: LOC, minutes: 5 } });
    await config.deleteLocation('zharden  x', admin);
    expect(await prisma.location.findUnique({ where: { code: LOC } })).toBeNull();
    expect((await lastAudit('location', LOC))?.action).toBe('delete');
  });

  it('"Xếp lại" ghi nhật ký dispatch/run', async () => {
    const svc = new DispatchService(prisma, settings, audit, { emit() {} } as never);
    await svc.run(DAY, admin, { overrides: { maxConcurrent: 3 } });
    const log = await lastAudit('dispatch', DAY);
    expect(log?.action).toBe('run');
    expect((log?.after as { settings: { maxConcurrent: number } }).settings.maxConcurrent).toBe(3);
  });
});
