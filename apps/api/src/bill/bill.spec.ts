import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BillOrder, buildBills } from '@qlbh/shared';
import { existsSync, writeFileSync } from 'fs';
import { AuthGuard } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { ConfigController, SettingsService } from '../config/config.controller';
import { BillController, billHash } from './bill.controller';
import { renderBillsPdf } from './bill.pdf';

/** Guard thật với phiên giả của vai trò cho trước. */
async function callAs(roles: string[], cls: object, handler: object) {
  const prisma = { session: { findUnique: async () => ({ expiresAt: new Date(Date.now() + 1e6), user: { id: 1, name: 'x', phone: 'x', roles, active: true, shipper: null } }) } };
  const ctx = { getHandler: () => handler, getClass: () => cls, switchToHttp: () => ({ getRequest: () => ({ headers: { cookie: 'sid=t' } }) }) };
  return new AuthGuard(new Reflector(), prisma as never).canActivate(ctx as never);
}

const orders: BillOrder[] = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1,
  code: `PTN-261211-${String(i + 1).padStart(4, '0')}`,
  slotMinutes: i === 11 ? null : 360 + 15 * (i % 4),
  customerName: ['Hoài Trần', 'Nguyễn Thị Thuỷ', 'Chị Ngọc Ánh'][i % 3],
  locationCode: i === 3 ? 'SA01' : 'H2',
  room: i === 3 ? null : String(2601 + i),
  note: i === 0 ? 'Giao 6h20\nĐể cửa' : i === 5 ? 'Ghi chú rất dài '.repeat(20) : null,
  total: 50000 + i * 12500,
  pickup: i === 10,
  items:
    i === 5
      ? Array.from({ length: 9 }, (_, k) => ({ name: `Món số ${k + 1} chân gà sả tắc`, qty: k + 1 }))
      : [
          { name: 'Bánh đúc', qty: 2 },
          { name: 'Chả cốm', qty: 1 },
        ],
}));
const shippers = [
  { id: 1, name: 'Thành', priority: 1 },
  { id: 2, name: 'Phượng', priority: 2 },
];
const stops = orders.slice(0, 9).map((o, i) => ({ orderId: o.id, shipperId: (i % 2) + 1, shipperTrip: 1 + Math.floor(i / 4), seq: (i % 4) + 1 }));
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('bill PDF', () => {
  it('12 bill → 2 trang A4; 10 bill → 1 trang', async () => {
    const bills = buildBills({ orders, stops, shippers });
    const pdf = await renderBillsPdf(bills, 'Lại Thị Phượng', { compress: false });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pages(pdf)).toBe(2);
    expect(pages(await renderBillsPdf(bills.slice(0, 10), '', { compress: false }))).toBe(1);
    if (process.env.BILL_SAMPLE) writeFileSync(process.env.BILL_SAMPLE, await renderBillsPdf(bills, 'Lại Thị Phượng'));
  });

  it('hash: đổi trạng thái giao/thu không đổi; đổi SL hoặc nhãn ship thì đổi', () => {
    const one = (o: Partial<BillOrder>, st = stops) => billHash(buildBills({ orders: [{ ...orders[0], ...o }], stops: st, shippers })[0]);
    const base = one({});
    expect(one({ deliveryStatus: 'delivered', paid: true } as never)).toBe(base);
    expect(one({ items: [{ name: 'Bánh đúc', qty: 3 }] })).not.toBe(base);
    expect(one({}, [{ ...stops[0], shipperId: 2 }])).not.toBe(base);
  });

  it('chỉ admin/entry in bill; chỉ admin sửa tên shop', async () => {
    const pdf = BillController.prototype.pdf;
    await expect(callAs(['shipper'], BillController, pdf)).rejects.toThrow(ForbiddenException);
    expect(await callAs(['entry'], BillController, pdf)).toBe(true);
    await expect(callAs(['entry'], ConfigController, ConfigController.prototype.putShop)).rejects.toThrow(ForbiddenException);
  });
});

// Phần chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const D = '2099-11-20';
const user = { id: 0, name: 'test', phone: 'test', roles: ['admin' as const], shipperId: null };

db('bill + cấu hình (DB)', () => {
  const prisma = new PrismaService();
  const settings = new SettingsService(prisma);
  const config = new ConfigController(prisma, settings, { log: async () => null } as never, { emit() {} } as never);
  const ctl = new BillController(prisma, settings);
  const date = new Date(`${D}T00:00:00Z`);
  let customerId: number;
  let productId: number;
  let shopBefore: unknown;
  let n = 0;
  const make = (qty = 1) =>
    prisma.order.create({ data: { code: `__T-${++n}`, date, customerId, slotMinutes: 390, total: 10000, items: { create: { productId, qty, unitPrice: 10000, unitProfit: 0, amount: 10000 * qty, profit: 0 } } } });
  const codes = async (changed: boolean) => (await ctl.print(D, changed)).bills.map((b) => b.code);

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { date } });
    await prisma.product.deleteMany({ where: { name: 'Ztest bill' } });
    await prisma.customer.deleteMany({ where: { name: 'Ztest bill' } });
    await prisma.shipper.deleteMany({ where: { name: { startsWith: 'Ztest' } } });
  };
  beforeAll(async () => {
    await cleanup();
    shopBefore = (await prisma.setting.findUnique({ where: { key: 'shop' } }))?.value;
    customerId = (await prisma.customer.create({ data: { name: 'Ztest bill' } })).id;
    productId = (await prisma.product.create({ data: { name: 'Ztest bill' } })).id;
  });
  afterAll(async () => {
    await cleanup();
    if (shopBefore === undefined) await prisma.setting.deleteMany({ where: { key: 'shop' } });
    else await prisma.setting.update({ where: { key: 'shop' }, data: { value: shopBefore as object } });
    await prisma.$disconnect();
  });

  it('ngày rỗng → 400; in cả ngày rồi chỉ đơn mới/đã sửa', async () => {
    await expect(ctl.print(D, false)).rejects.toThrow('Ngày này chưa có đơn');
    const a = await make();
    const b = await make();
    expect(await codes(false)).toEqual([a.code, b.code]);
    await expect(ctl.print(D, true)).rejects.toThrow('Không có đơn mới hoặc đã sửa từ lần in trước');
    await prisma.order.update({ where: { id: a.id }, data: { deliveryStatus: 'delivered', paid: true } });
    await expect(ctl.print(D, true)).rejects.toThrow('Không có đơn mới hoặc đã sửa từ lần in trước');
    const c = await make();
    await prisma.orderItem.updateMany({ where: { orderId: b.id }, data: { qty: 5 } });
    expect((await codes(true)).sort()).toEqual([b.code, c.code].sort());
    expect(await codes(false)).toHaveLength(3);
  });

  it('nhãn viết tắt trùng chữ cái đầu → 400; nhập nhãn riêng thì lưu được', async () => {
    const base = { priority: 99, active: true };
    await config.saveShipper({ ...base, name: 'Ztest Thành' }, user);
    await expect(config.saveShipper({ ...base, name: 'Ztest Tâm' }, user)).rejects.toThrow(/trùng với người ship Ztest Thành/);
    const tm = await config.saveShipper({ ...base, name: 'Ztest Tâm', shortLabel: ' Zt ' }, user);
    expect(tm.shortLabel).toBe('Zt');
    expect(await config.saveShipper({ ...base, id: tm.id, name: 'Ztest Tâm', shortLabel: 'Zt' }, user)).toMatchObject({ id: tm.id });
  });

  it('lưu rồi đọc lại tên shop', async () => {
    await config.putShop({ name: '  Lại Thị Phượng ' }, user);
    expect(await config.shop()).toEqual({ name: 'Lại Thị Phượng' });
    await expect(config.putShop({ name: 'x'.repeat(61) }, user)).rejects.toThrow('Tên shop tối đa 60 ký tự');
  });
});
