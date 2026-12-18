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

db('nhập giá hàng loạt theo ngày (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const catalog = new CatalogService(prisma, audit, events);

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: 'Ztest bulk' } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: 'Ztest bulk' } } });
    await prisma.customer.deleteMany({ where: { name: 'Ztest bulk' } });
  };
  const product = async (name: string) =>
    (await prisma.product.create({ data: { name, prices: { create: { tier: 'retail', effectiveFrom: new Date('2099-01-01'), price: 10000, profit: 1000 } } } })).id;
  const live = (productId: number) => prisma.price.findMany({ where: { productId, deletedAt: null }, orderBy: { effectiveFrom: 'asc' } });
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('lưu nhiều món theo giá vốn → lãi = giá − vốn', async () => {
    const a = await product('Ztest bulk Ngô');
    const b = await product('Ztest bulk Giò');
    expect(
      await catalog.bulkPrices(
        { effectiveFrom: '2099-02-01', items: [{ productId: a, price: 15000, cost: 10000 }, { productId: b, price: 190000, cost: 150000 }] },
        user.id,
      ),
    ).toEqual({ saved: 2 });
    expect((await live(a)).at(-1)).toMatchObject({ tier: 'retail', price: 15000, profit: 5000 });
    expect((await live(b)).at(-1)).toMatchObject({ price: 190000, profit: 40000 });
  });

  it('một dòng lỗi → không lưu dòng nào, lỗi nêu tên món', async () => {
    const a = await product('Ztest bulk Cá');
    const b = await product('Ztest bulk Cánh gà');
    const run = catalog.bulkPrices({ effectiveFrom: '2099-02-01', items: [{ productId: a, price: 15000, cost: 10000 }, { productId: b, price: 0, cost: 0 }] }, user.id);
    await expect(run).rejects.toThrow('Ztest bulk Cánh gà: Giá bán phải > 0');
    expect(await live(a)).toHaveLength(1);
  });

  it('trùng ngày → xoá mềm mức cũ, còn đúng một mức sống', async () => {
    const a = await product('Ztest bulk Chả');
    await catalog.bulkPrices({ effectiveFrom: '2099-02-01', items: [{ productId: a, price: 14000, profit: 4000 }] }, user.id);
    await catalog.bulkPrices({ effectiveFrom: '2099-02-01', items: [{ productId: a, price: 15000, cost: 10000 }] }, user.id);
    const sameDay = await prisma.price.findMany({ where: { productId: a, effectiveFrom: new Date('2099-02-01') }, orderBy: { id: 'asc' } });
    expect(sameDay.map((p) => [p.price, p.deletedAt != null])).toEqual([
      [14000, true],
      [15000, false],
    ]);
    // Thêm giá từng món vẫn báo trùng.
    await expect(catalog.addPrice(a, { tier: 'retail', effectiveFrom: '2099-02-01', price: 16000, profit: 1000 }, user.id)).rejects.toThrow(
      'Đã có mức giá cùng món, cùng loại, cùng ngày áp dụng',
    );
  });

  it('lô về quá khứ: impact đếm đúng, cập nhật lại dòng đơn và tổng đơn', async () => {
    const a = await product('Ztest bulk Đậu');
    const b = await product('Ztest bulk Rau');
    const customerId = (await prisma.customer.create({ data: { name: 'Ztest bulk' } })).id;
    const o1 = await orders.create({ date: '2099-03-01', customerId, items: [{ productId: a, qty: 2 }, { productId: b, qty: 1 }] }, user);
    const o2 = await orders.create({ date: '2099-03-05', customerId, items: [{ productId: a, qty: 1 }] }, user);
    const lot = { effectiveFrom: '2099-03-01', items: [{ productId: a, price: 12000, cost: 9000 }, { productId: b, price: 11000, cost: 9000 }] };
    expect(await catalog.bulkImpact(lot)).toEqual({ lines: 3 });

    await catalog.bulkPrices({ ...lot, repriceOrders: true }, user.id);
    const after1 = await orders.one(o1.id);
    expect(after1.items.map((i) => i.unitPrice)).toEqual([12000, 11000]);
    expect([after1.total, after1.profit]).toEqual([35000, 8000]);
    // Mỗi mức giá của lô tính lại đơn một lần → đơn có 2 món đổi giá tăng version 2 lần.
    expect(after1.version).toBeGreaterThan(o1.version);
    expect((await orders.one(o2.id)).total).toBe(12000);
  });
});
