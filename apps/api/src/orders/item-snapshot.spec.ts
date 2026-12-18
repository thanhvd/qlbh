// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { CatalogService } from '../catalog/catalog.service';
import { OrdersService } from './orders.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('dòng đơn chốt tên món và đơn vị (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const catalog = new CatalogService(prisma, audit, events);

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: 'Ztest snapshot' } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: 'Ztest snap' } } });
    await prisma.customer.deleteMany({ where: { name: 'Ztest snapshot' } });
  };
  const product = async (name: string, unit = 'kg') =>
    (
      await prisma.product.create({
        data: { name, unit, allowDecimal: true, prices: { create: { tier: 'retail', effectiveFrom: new Date('2099-01-01'), price: 10000, profit: 1000 } } },
      })
    ).id;
  let customerId: number;
  beforeAll(async () => {
    await cleanup();
    customerId = (await prisma.customer.create({ data: { name: 'Ztest snapshot' } })).id;
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('đổi tên/đơn vị món không đổi dòng đã lưu; sửa đơn giữ tên cũ, món mới lấy tên hiện tại', async () => {
    const a = await product('Ztest snap Giò');
    const b = await product('Ztest snap Chả');
    const o = await orders.create({ date: '2099-03-01', customerId, items: [{ productId: a, qty: 1.5 }] }, user);
    expect(o.items[0]).toMatchObject({ productName: 'Ztest snap Giò', unit: 'kg' });

    await catalog.update(a, { name: 'Ztest snap Giò lụa', unit: 'lạng' }, user.id);
    expect((await orders.one(o.id)).items[0]).toMatchObject({ productName: 'Ztest snap Giò', unit: 'kg', qty: 1.5 });

    // Đổi ngày giao (giá bị lấy lại) và thêm món mới.
    const edited = await orders.update(o.id, { date: '2099-03-02', customerId, version: o.version, items: [{ productId: a, qty: 2 }, { productId: b, qty: 1 }] }, user);
    expect(edited.items.map((i) => [i.productName, i.unit])).toEqual([
      ['Ztest snap Giò', 'kg'],
      ['Ztest snap Chả', 'kg'],
    ]);

    // Đơn mới sau khi đổi tên lấy tên hiện tại.
    const fresh = await orders.create({ date: '2099-03-01', customerId, items: [{ productId: a, qty: 1 }] }, user);
    expect(fresh.items[0]).toMatchObject({ productName: 'Ztest snap Giò lụa', unit: 'lạng' });
  });

  it('ghép món: dòng chuyển sang món giữ lại nhưng giữ tên cũ', async () => {
    const keep = await product('Ztest snap Ngô');
    const merged = await product('Ztest snap Ngô ngày 20/11');
    const o = await orders.create({ date: '2099-03-01', customerId, items: [{ productId: merged, qty: 1 }] }, user);
    await catalog.merge(keep, merged, user.id);
    expect((await orders.one(o.id)).items[0]).toMatchObject({ productId: keep, productName: 'Ztest snap Ngô ngày 20/11' });
  });
});
