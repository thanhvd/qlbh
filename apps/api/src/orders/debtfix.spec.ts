// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua; phần không cần DB vẫn chạy.
import * as bcrypt from 'bcryptjs';
import { existsSync } from 'fs';
import { AuthController, DUMMY_PIN_HASH } from '../auth/auth.controller';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService, toDate } from '../common/prisma.service';
import { OrdersService } from './orders.service';

jest.mock('bcryptjs', () => {
  const real = jest.requireActual('bcryptjs');
  return { ...real, compare: jest.fn(real.compare) };
});
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

it('ngày không có thật bị từ chối (#13)', () => {
  expect(() => toDate('2026-02-30')).toThrow('Ngày không hợp lệ');
  expect(() => toDate('2026-13-01')).toThrow('Ngày không hợp lệ');
  expect(() => toDate('20261201')).toThrow('Ngày không hợp lệ');
  expect(toDate('2028-02-29').toISOString()).toBe('2028-02-29T00:00:00.000Z');
});

it('SĐT không có / tài khoản khoá vẫn chạy bcrypt như PIN sai (#42)', async () => {
  expect(bcrypt.getRounds(DUMMY_PIN_HASH)).toBe(10);
  const spy = bcrypt.compare as jest.Mock;
  const locked = { id: 1, active: true, lockedUntil: new Date(Date.now() + 60_000), pinHash: DUMMY_PIN_HASH };
  for (const found of [null, locked]) {
    const auth = new AuthController({ user: { findUnique: async () => found } } as never);
    spy.mockClear();
    await expect(auth.login({ phone: '0999000141', pin: '1234' }, { ip: 'zdebtfix-ip' } as never, {} as never)).rejects.toThrow('Sai số điện thoại hoặc PIN');
    expect(spy).toHaveBeenCalledWith('1234', DUMMY_PIN_HASH);
  }
});

db('thu nợ theo lô, tin đòi tiền chỉ đơn Còn nợ, đổi khách đổi mức giá (#3, #4, #11, DB)', () => {
  const prisma = new PrismaService();
  const svc = new OrdersService(prisma, new AuditService(prisma), { emit() {} } as never, {} as never);
  let retail: number;
  let wholesale: number;
  let productId: number;

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: 'Zdebtfix' } } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: 'Zdebtfix' } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'Zdebtfix' } } });
  };
  const make = async (customerId: number, date: string, status?: object) => {
    const o = await svc.create({ date, customerId, items: [{ productId, qty: 1 }] }, user);
    return status ? svc.setStatus(o.id, status, user) : o;
  };
  beforeAll(async () => {
    await cleanup();
    retail = (await prisma.customer.create({ data: { name: 'Zdebtfix Lẻ' } })).id;
    wholesale = (await prisma.customer.create({ data: { name: 'Zdebtfix Sỉ', priceTier: 'wholesale' } })).id;
    const from = new Date('2000-01-01');
    productId = (
      await prisma.product.create({
        data: { name: 'Zdebtfix món', prices: { create: [{ effectiveFrom: from, price: 10000, profit: 1000 }, { tier: 'wholesale', effectiveFrom: from, price: 8000, profit: 500 }] } },
      })
    ).id;
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('#3: một đơn lỗi thì cả lô thu nợ không ghi', async () => {
    const a = await make(retail, '2099-12-01', { deliveryStatus: 'delivered' });
    await expect(svc.pay([a.id, 999_999_999], true, 'cash', user)).rejects.toThrow('Không tìm thấy đơn');
    expect((await svc.one(a.id)).paid).toBe(false);
    await svc.pay([a.id], true, 'transfer', user);
    expect(await svc.one(a.id)).toMatchObject({ paid: true, paidVia: 'debt', paymentMethod: 'transfer' });
  });

  it('#4: tin đòi tiền và +1 nhắc chỉ gồm đơn Còn nợ; bấm nhầm vẫn bớt được', async () => {
    const owing = await make(retail, '2099-12-02', { deliveryStatus: 'delivered' });
    const paid = await make(retail, '2099-12-03', { deliveryStatus: 'delivered', paid: true });
    const notDelivered = await make(retail, '2099-12-04');
    const { text } = await svc.debtMessage([owing.id, paid.id, notDelivered.id], user);
    expect(text).toBe('Zdebtfix Lẻ ơi, đơn ngày 02/12 tổng 10.000đ ạ');
    expect((await svc.one(owing.id)).reminderCount).toBe(1);
    expect((await svc.one(paid.id)).reminderCount).toBe(0);
    expect((await svc.one(notDelivered.id)).reminderCount).toBe(0);
    await expect(svc.debtMessage([paid.id, notDelivered.id], user)).rejects.toThrow('Không có đơn còn nợ');
    await expect(svc.remind([owing.id, paid.id], 1, user)).rejects.toThrow('không còn nợ');
    expect((await svc.one(owing.id)).reminderCount).toBe(1); // cả lô không ghi
    await svc.remind([owing.id], -1, user);
    expect((await svc.one(owing.id)).reminderCount).toBe(0);
  });

  it('#11: sửa đơn sang khách khác mức giá lấy lại giá theo mức mới; cùng mức thì giữ giá đã chốt', async () => {
    const o = await make(retail, '2099-12-05');
    expect(o.items[0].unitPrice).toBe(10000);
    const toWholesale = await svc.update(o.id, { date: o.date, customerId: wholesale, items: [{ productId, qty: 2 }], version: o.version }, user);
    expect(toWholesale.items[0]).toMatchObject({ unitPrice: 8000, unitProfit: 500 });
    expect(toWholesale.total).toBe(16000);
    // Cùng khách Sỉ, đổi giá Sỉ sau đó → sửa SL vẫn giữ 8.000đ đã chốt.
    await prisma.price.updateMany({ where: { productId, tier: 'wholesale' }, data: { price: 9000 } });
    const same = await svc.update(o.id, { date: o.date, items: [{ productId, qty: 3 }], version: toWholesale.version }, user);
    expect(same.items[0].unitPrice).toBe(8000);
  });
});
