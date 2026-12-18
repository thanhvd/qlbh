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

db('cập nhật lại giá Lẻ (#12, DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const catalog = new CatalogService(prisma, audit, events);

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: 'Ztest reprice' } } } });
    await prisma.product.deleteMany({ where: { name: 'Ztest reprice' } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'Ztest reprice' } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('gồm khách Sỉ đang dùng giá Lẻ vì chưa có giá Sỉ tại ngày đơn', async () => {
    const productId = (
      await prisma.product.create({
        data: {
          name: 'Ztest reprice',
          prices: {
            create: [
              { tier: 'retail', effectiveFrom: new Date('2099-01-01'), price: 10000, profit: 1000 },
              { tier: 'wholesale', effectiveFrom: new Date('2099-06-01'), price: 8000, profit: 500 },
            ],
          },
        },
      })
    ).id;
    const retail = (await prisma.customer.create({ data: { name: 'Ztest reprice lẻ' } })).id;
    const wholesale = (await prisma.customer.create({ data: { name: 'Ztest reprice sỉ', priceTier: 'wholesale' } })).id;
    const make = (customerId: number, date: string) => orders.create({ date, customerId, items: [{ productId, qty: 1 }] }, user);
    const r = await make(retail, '2099-03-01');
    const wFallback = await make(wholesale, '2099-03-01');
    const w = await make(wholesale, '2099-07-01');
    expect([r.items[0].unitPrice, wFallback.items[0].unitPrice, w.items[0].unitPrice]).toEqual([10000, 10000, 8000]);

    expect(await catalog.repriceImpact(productId, 'retail', '2099-02-01')).toEqual({ lines: 2 });
    await catalog.addPrice(productId, { tier: 'retail', effectiveFrom: '2099-02-01', price: 12000, profit: 2000, repriceOrders: true }, user.id);
    const price = async (id: number) => (await orders.one(id)).items[0].unitPrice;
    expect([await price(r.id), await price(wFallback.id), await price(w.id)]).toEqual([12000, 12000, 8000]);
    expect((await orders.one(wFallback.id)).total).toBe(12000);
  });
});
