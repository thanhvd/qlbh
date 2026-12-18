// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { BadRequestException } from '@nestjs/common';
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { SettingsService } from '../config/config.controller';
import { OrdersService } from '../orders/orders.service';
import { DispatchController, DispatchService } from './dispatch.controller';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const admin: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('xếp ship: nhãn tự động, lịch sử, tỉ lệ trùng, #17–#21 (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const settings = new SettingsService(prisma);
  const svc = new DispatchService(prisma, settings, audit, events);
  const ctl = new DispatchController(svc, new OrdersService(prisma, audit, events, settings));
  const DATES = ['2099-12-01', '2099-12-02', '2099-12-03', '2099-12-04'].map((d) => new Date(`${d}T00:00:00Z`));
  let A: number, B: number, customer: number, savedSetting: unknown;
  let n = 0;

  const cleanup = async () => {
    await prisma.dispatchPlan.deleteMany({ where: { date: { in: DATES } } });
    await prisma.dispatchSnapshot.deleteMany({ where: { date: { in: DATES } } });
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: 'Zdisp' } } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'Zdisp' } } });
    await prisma.shipper.deleteMany({ where: { name: { startsWith: 'Zdisp' } } });
  };
  beforeAll(async () => {
    await cleanup();
    savedSetting = (await prisma.setting.findUnique({ where: { key: 'dispatch' } }))?.value;
    // Ưu tiên âm để là 2 người đầu dù DB dev có người ship khác.
    A = (await prisma.shipper.create({ data: { name: 'Zdisp A', priority: -100 } })).id;
    B = (await prisma.shipper.create({ data: { name: 'Zdisp B', priority: -99 } })).id;
    customer = (await prisma.customer.create({ data: { name: 'Zdisp khách' } })).id;
  });
  afterAll(async () => {
    await cleanup();
    if (savedSetting === undefined) await prisma.setting.deleteMany({ where: { key: 'dispatch' } });
    else await prisma.setting.update({ where: { key: 'dispatch' }, data: { value: savedSetting as object } });
    await prisma.$disconnect();
  });

  // Tòa chưa khai báo → 20 phút, Xa: 2 đơn cùng tòa cho A (20 + 15 + 5 về ≤ 50), đơn thứ 3 sang B.
  const order = async (date: string, room: string, slotMinutes = 360) =>
    (
      await prisma.order.create({
        data: { code: `Zdisp-${process.pid}-${++n}`, date: new Date(`${date}T00:00:00Z`), customerId: customer, slotMinutes, locationCode: 'ZD1', room },
      })
    ).id;
  const stop = async (date: string, orderId: number) => (await svc.get(date))!.stops.find((s) => s.orderId === orderId)!;

  it('#17: chốt hoặc bỏ ghim khi chưa có phương án → 400', async () => {
    await expect(svc.finalize('2099-12-01', admin)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.unpin('2099-12-01', 1, admin)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('nhãn tự động giữ sau kéo-thả; lịch sử auto/manual/final; tỉ lệ trùng; #21 không tăng phiên bản', async () => {
    const D = '2099-12-01';
    const [o1, o2, o3] = [await order(D, '101'), await order(D, '102'), await order(D, '103')];
    const v1 = (await svc.run(D, admin, { overrides: {} }))!;
    expect(v1.stops.map((s) => [s.orderId, s.label, s.autoLabel])).toEqual([
      [o1, 'Zdisp A (1.1)', 'Zdisp A (1.1)'],
      [o2, 'Zdisp A (1.2)', 'Zdisp A (1.2)'],
      [o3, 'Zdisp B (1.1)', 'Zdisp B (1.1)'],
    ]);

    await svc.move(D, { orderId: o2, shipperId: A, seq: 1 }, admin);
    expect(await stop(D, o2)).toMatchObject({ label: 'Zdisp A (1.1)', autoLabel: 'Zdisp A (1.2)', manual: true });

    // "Giao muộn hơn" ở vị trí cuối (o1 đang là A 1.2): không đổi gì, phiên bản giữ 2.
    expect((await svc.move(D, { orderId: o1, shipperId: A, seq: 3 }, admin))!.version).toBe(2);

    await svc.finalize(D, admin);
    const h = await svc.history(D);
    expect(h.map((x) => [x.kind, x.version])).toEqual([['final', 2], ['manual', 2], ['auto', 1]]);
    expect(h[0].stops.find((s) => s.orderId === o2)).toEqual({ orderId: o2, shipperId: A, label: 'Zdisp A (1.1)', autoShipperId: A, autoLabel: 'Zdisp A (1.2)', manual: true });

    expect(await svc.matchStats(D, D)).toEqual({ days: [{ date: D, stops: 3, sameShipper: 3, sameLabel: 1 }], total: { stops: 3, sameShipper: 3, sameLabel: 1 } });

    // Xếp lại (phiên bản 3) không đụng bản chụp lúc chốt; ngày chưa chốt không có trong thống kê.
    await svc.run(D, admin);
    const h2 = await svc.history(D);
    expect(h2.map((x) => [x.kind, x.version])).toEqual([['auto', 3], ['final', 2], ['manual', 2], ['auto', 1]]);
    expect(h2[1]).toEqual(h[0]);
    expect((await svc.matchStats('2099-12-02', '2099-12-31')).days).toEqual([]);
  });

  it('lịch sử và thống kê chỉ admin; match-stats khai báo trước :date', () => {
    const roles = (m: keyof DispatchController) => Reflect.getMetadata('roles', DispatchController.prototype[m]);
    expect(roles('history')).toEqual(['admin']);
    expect(roles('matchStats')).toEqual(['admin']);
    const names = Object.getOwnPropertyNames(DispatchController.prototype);
    expect(names.indexOf('matchStats')).toBeLessThan(names.indexOf('get'));
  });

  it('#18: không gửi overrides → cấu hình chung hiện tại + ghi đè đã lưu của ngày', async () => {
    const D = '2099-12-02';
    await order(D, '201');
    await prisma.setting.upsert({ where: { key: 'dispatch' }, create: { key: 'dispatch', value: { maxPerTrip: 50 } }, update: { value: { maxPerTrip: 50 } } });
    await svc.run(D, admin, { overrides: { maxConcurrent: 3 } });
    await prisma.setting.update({ where: { key: 'dispatch' }, data: { value: { maxPerTrip: 60 } } });
    expect((await svc.run(D, admin))!.settings).toMatchObject({ maxConcurrent: 3, maxPerTrip: 60 });
    expect((await svc.run(D, admin, { overrides: {} }))!.settings).toMatchObject({ maxConcurrent: 2, maxPerTrip: 60 });
  });

  it('#19: người ship không thấy bản nháp; admin vẫn thấy', async () => {
    const D = '2099-12-02';
    const shipper: AuthUser = { id: 0, name: 's', phone: 's', roles: ['shipper'], shipperId: A };
    expect(await ctl.mine(D, shipper)).toEqual({ status: null, stops: [] });
    expect((await ctl.mine(D, { ...admin, shipperId: A })).status).toBe('draft');
    await svc.finalize(D, admin);
    expect((await ctl.mine(D, shipper)).status).toBe('final');
  });

  it('#20: đơn ghim cho người nghỉ hoặc ngoài khung giờ được bỏ ghim và chia lại; chuyển cho người nghỉ → 400', async () => {
    const D = '2099-12-03';
    const date = new Date(`${D}T00:00:00Z`);
    const o = await order(D, '301');
    await svc.run(D, admin, { overrides: {} });
    await svc.move(D, { orderId: o, shipperId: B }, admin);
    expect(await stop(D, o)).toMatchObject({ shipperId: B, manual: true });

    await prisma.shipperAvailability.create({ data: { shipperId: B, date, off: false, acceptFrom: 420 } });
    await svc.run(D, admin);
    expect(await stop(D, o)).toMatchObject({ shipperId: A, manual: false, label: 'Zdisp A (1.1)' });

    await prisma.shipperAvailability.update({ where: { shipperId_date: { shipperId: B, date } }, data: { off: true, acceptFrom: null } });
    await expect(svc.move(D, { orderId: o, shipperId: B }, admin)).rejects.toThrow('nghỉ hoặc không nhận ca');
  });
});
