// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { CatalogService } from './catalog.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('đơn vị phụ của món (#35, DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const catalog = new CatalogService(prisma, audit, events);

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: 'ZsubUnit' } } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: 'ZsubUnit' } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'ZsubUnit' } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('khai báo, kiểm tra, bỏ đơn vị phụ; đơn cũ giữ số lượng', async () => {
    const base = { group: '', unit: 'kg', allowDecimal: true, price: 200000, profit: 50000, effectiveFrom: '2000-01-01' };
    await expect(catalog.create({ ...base, name: 'ZsubUnit thiếu', subUnit: 'lạng' }, 0)).rejects.toThrow('Đơn vị phụ cần có tên và hệ số quy đổi');
    await expect(catalog.create({ ...base, name: 'ZsubUnit 0', subUnit: 'lạng', subUnitFactor: 0 }, 0)).rejects.toThrow('Hệ số quy đổi phải > 0');

    const p = await catalog.create({ ...base, name: 'ZsubUnit giò' }, 0);
    expect(p.subUnit).toBeNull();
    await expect(catalog.update(p.id, { subUnit: 'lạng' }, 0)).rejects.toThrow('Đơn vị phụ cần có tên và hệ số quy đổi');
    await catalog.update(p.id, { subUnit: 'lạng', subUnitFactor: 0.1 }, 0);
    const listed = (await catalog.list('2099-12-21', true)).find((x) => x.id === p.id)!;
    expect(listed).toMatchObject({ subUnit: 'lạng', subUnitFactor: 0.1 });

    const customerId = (await prisma.customer.create({ data: { name: 'ZsubUnit khách' } })).id;
    const o = await orders.create({ date: '2099-12-21', customerId, items: [{ productId: p.id, qty: 0.3 }] }, user);
    await catalog.update(p.id, { subUnit: null, subUnitFactor: null }, 0);
    expect((await catalog.detail(p.id)).subUnit).toBeNull();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: o.id } });
    expect(Number(item.qty)).toBe(0.3);
    expect(item.amount).toBe(60000);
  });
});
