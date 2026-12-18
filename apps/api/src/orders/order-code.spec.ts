// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { ImportController } from '../import/import.controller';
import { OrdersService } from './orders.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;

// Ngày xa để không đụng dữ liệu dev; dọn trước và sau.
const D1 = '2099-12-11';
const D2 = '2099-12-12';
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('mã đơn (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const svc = new OrdersService(prisma, audit, events, {} as never);
  let customerId: number;
  let productId: number;

  const cleanup = async () => {
    const where = { date: { in: [new Date(`${D1}T00:00:00Z`), new Date(`${D2}T00:00:00Z`)] } };
    await prisma.order.deleteMany({ where });
    await prisma.orderCodeCounter.deleteMany({ where });
    await prisma.product.deleteMany({ where: { name: '__test mã đơn' } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: '__test' } } });
  };
  const make = (date = D1) => svc.create({ date, customerId, items: [{ productId, qty: 1 }] }, user);

  beforeAll(async () => {
    await cleanup();
    customerId = (await prisma.customer.create({ data: { name: '__test khách' } })).id;
    productId = (await prisma.product.create({ data: { name: '__test mã đơn', prices: { create: { effectiveFrom: new Date('2000-01-01'), price: 10000, profit: 1000 } } } })).id;
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('cấp số theo ngày, không dùng lại, cố định khi sửa/huỷ, nhân bản lấy mã mới', async () => {
    const [a, b, c] = [await make(), await make(), await make()];
    expect([a.code, b.code, c.code]).toEqual(['PTN-991211-0001', 'PTN-991211-0002', 'PTN-991211-0003']);
    await svc.remove(b.id, user);
    expect((await make()).code).toBe('PTN-991211-0004');
    expect((await svc.setStatus(a.id, { deliveryStatus: 'cancelled' }, user)).code).toBe('PTN-991211-0001');
    const moved = await svc.update(c.id, { date: D2, slotMinutes: 420, customerId, items: [{ productId, qty: 2 }], version: c.version, code: 'X' } as never, user);
    expect(moved.code).toBe('PTN-991211-0003');
    expect((await svc.duplicate(c.id, D2, user)).code).toBe('PTN-991212-0001');
    expect((await svc.create({ date: D2, customerId, items: [{ productId, qty: 1 }], code: 'PTN-991212-0009' } as never, user)).code).toBe('PTN-991212-0002');
  });

  it('tạo đồng thời cùng ngày → mã khác nhau, không lỗi', async () => {
    const xs = await Promise.all(Array.from({ length: 5 }, () => make()));
    expect(new Set(xs.map((x) => x.code)).size).toBe(5);
  });

  it('nhập sheet giữ mã cột R; đơn tạo sau nhận số kế tiếp; nhập lại không đổi mã', async () => {
    const ctl = new ImportController(prisma, audit, events, svc);
    const csv = [
      'Ngày,Ca,Khách hàng,Tòa,Phòng,Món,SL,ĐVT,Đơn giá,Lãi/ĐVT,± Điều chỉnh (đ),Thành tiền,Lãi,Giờ giao / Ghi chú,Đã giao,Đã thu tiền,Thu nợ,Mã đơn',
      `12/12/2099,,__test Hoài,,,__test mã đơn,1,,10,1,,10,1,,TRUE,TRUE,,PTN-991212-0020`,
      `12/12/2099,,__test Hoài,,,__test mã đơn,1,,10,1,,10,1,,TRUE,TRUE,,PTN-991212-0020`,
      `12/12/2099,,__test Mai,,,__test mã đơn,1,,10,1,,10,1,,TRUE,TRUE,,`,
      `12/12/2099,,__test Lan,,,__test mã đơn,1,,10,1,,10,1,,TRUE,TRUE,,PTN-991212-0001`,
    ].join('\n');
    const files = { orders: [{ buffer: Buffer.from(csv), originalname: 'so-don.csv' }] } as never;
    const commit = () => ctl.commit(files, { dateFormat: 'mdy' }, user);
    const codes = async () =>
      Object.fromEntries(
        (await prisma.order.findMany({ where: { importKey: { not: null }, date: new Date(`${D2}T00:00:00Z`) }, include: { customer: true } })).map((o) => [o.customer.name, o.code]),
      );

    const r = await commit();
    const first = await codes();
    expect(first['__test Hoài']).toBe('PTN-991212-0020');
    expect(first['__test Mai']).toBe('PTN-991212-0021'); // trống → cấp sau số lớn nhất của sheet
    expect(first['__test Lan']).toBe('PTN-991212-0022'); // 0001 đã là của đơn app → cấp mới + cảnh báo
    expect(r.warnings.map((w) => w.message)).toContain('Thiếu mã đơn — cấp mã mới nếu đơn chưa có mã');
    expect(r.warnings.some((w) => w.message.startsWith('Mã đơn "PTN-991212-0001" đã là mã của đơn #'))).toBe(true);
    expect((await make(D2)).code).toBe('PTN-991212-0023');

    await commit();
    expect(await codes()).toEqual(first);
  });
});
