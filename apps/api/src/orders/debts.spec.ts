// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { CustomersController } from '../customers/customers.controller';
import { OrdersService } from './orders.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('Thu nợ include + ca hay dùng (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const svc = new OrdersService(prisma, audit, events, {} as never);
  let customerId: number;
  let productId: number;

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: 'Ztest debts' } } });
    await prisma.product.deleteMany({ where: { name: 'Ztest debts' } });
    await prisma.customer.deleteMany({ where: { name: 'Ztest debts' } });
  };
  const make = (date: string, slotMinutes?: number) => svc.create({ date, slotMinutes, customerId, items: [{ productId, qty: 1 }] }, user);
  beforeAll(async () => {
    await cleanup();
    customerId = (await prisma.customer.create({ data: { name: 'Ztest debts' } })).id;
    productId = (await prisma.product.create({ data: { name: 'Ztest debts', prices: { create: { effectiveFrom: new Date('2000-01-01'), price: 10000, profit: 1000 } } } })).id;
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('mặc định Còn nợ; include thêm Đã thu / Chưa giao; không bao giờ có đơn huỷ', async () => {
    const owing = await make('2099-11-01');
    await svc.setStatus(owing.id, { deliveryStatus: 'delivered' }, user);
    const paidOnDelivery = await make('2099-11-02');
    await svc.setStatus(paidOnDelivery.id, { deliveryStatus: 'delivered', paid: true, paymentMethod: 'cash' }, user);
    const notDelivered = await make('2099-11-03');
    const cancelled = await make('2099-11-04');
    await svc.setStatus(cancelled.id, { deliveryStatus: 'cancelled' }, user);

    const ids = async (inc: { paid?: boolean; notDelivered?: boolean }) => (await svc.debts(inc, customerId)).map((o) => o.id);
    expect(await ids({})).toEqual([owing.id]);
    expect(await ids({ paid: true })).toEqual([owing.id, paidOnDelivery.id]);
    expect(await ids({ notDelivered: true })).toEqual([owing.id, notDelivered.id]);
    expect(await ids({ paid: true, notDelivered: true })).toEqual([owing.id, paidOnDelivery.id, notDelivered.id]);
  });

  it('ca hay dùng = ca nhiều đơn nhất, hoà lấy ca có đơn gần nhất, bỏ đơn huỷ', async () => {
    await prisma.order.deleteMany({ where: { customerId } });
    const ctl = new CustomersController(prisma, audit, events);
    const slot = async () => (await ctl.list()).find((c) => c.id === customerId)!.defaultSlot;
    expect(await slot()).toBeNull();
    await make('2099-10-01', 390);
    expect(await slot()).toBe(390); // đơn đầu tiên có ca
    for (const d of ['2099-10-02', '2099-10-03']) await make(d, 360);
    expect(await slot()).toBe(360);
    await make('2099-10-04', 390);
    expect(await slot()).toBe(390); // hoà 2–2, 6h30 gần nhất
    for (const d of ['2099-10-05', '2099-10-06', '2099-10-07']) await svc.setStatus((await make(d, 420)).id, { deliveryStatus: 'cancelled' }, user);
    expect(await slot()).toBe(390);
  });
});
