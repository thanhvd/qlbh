// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { Reflector } from '@nestjs/core';
import { existsSync } from 'fs';
import { lastValueFrom, of } from 'rxjs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { HideProfitInterceptor } from '../common/hide-profit.interceptor';
import { PrismaService } from '../common/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { PrepController } from '../prep/prep.controller';
import { RecipesService } from '../recipes/recipes.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };
const entry: AuthUser = { ...user, roles: ['entry'] };

db('kho (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const svc = new InventoryService(prisma, audit, events);
  const recipes = new RecipesService(prisma, audit, events);
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const prep = new PrepController(prisma, { dispatchSettings: async () => ({ mergeWindow: 15 }) } as never, events, recipes, svc);
  const P = 'Zinv';
  const lastAudit = (entityId: number) =>
    prisma.auditLog.findFirstOrThrow({ where: { entity: 'stockEntry', entityId: String(entityId) }, orderBy: { id: 'desc' } });

  const cleanup = async () => {
    const items = { OR: [{ product: { name: { startsWith: P } } }, { ingredient: { name: { startsWith: P } } }] };
    await prisma.stockEntry.updateMany({ where: items, data: { lotId: null } });
    await prisma.stockUsage.deleteMany({ where: { OR: [{ entry: items }, { ingredient: { name: { startsWith: P } } }] } });
    await prisma.stockEntry.deleteMany({ where: items });
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: P } } } });
    await prisma.recipe.deleteMany({ where: items });
    await prisma.product.deleteMany({ where: { name: { startsWith: P } } });
    await prisma.ingredient.deleteMany({ where: { name: { startsWith: P } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: P } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  const ing = async (name: string, unit: string, kind: 'raw' | 'semi' = 'raw') =>
    (await recipes.createIngredient({ name: `${P} ${name}`, unit, kind }, user.id)).id;
  const product = async (name: string, shelfLifeDays: number | null = null) =>
    (
      await prisma.product.create({
        data: { name: `${P} ${name}`, unit: 'hộp', shelfLifeDays, prices: { create: { effectiveFrom: new Date('2099-01-01'), price: 30000, profit: 10000 } } },
      })
    ).id;
  let custId = 0;
  const order = async (date: string, productId: number, qty: number) => {
    if (!custId) custId = (await prisma.customer.create({ data: { name: `${P} khách` } })).id;
    return orders.create({ date, customerId: custId, items: [{ productId, qty }] }, user);
  };
  const remaining = async (key: string, date: string) =>
    Object.fromEntries((await svc.detail(key, date)).lots.map((l) => [l.id, l.remaining]));

  it('nhập có giá, nấu trừ theo công thức một tầng, chụp lại lượng trừ', async () => {
    const chanGa = await ing('Chân gà', 'kg');
    const sot = await ing('Nước sốt Thái', 'lít', 'semi');
    const mon = await product('Chân gà sốt Thái', 8);
    await recipes.saveRecipe({ kind: 'product', id: mon }, { yieldQty: 10, lines: [{ ingredientId: chanGa, qty: 1.5 }, { ingredientId: sot, qty: 0.5 }] }, user.id);

    const nhap = await svc.create({ kind: 'in', key: `ingredient:${chanGa}`, date: '2099-12-18', qty: 5, unitCost: 85000 }, user.id);
    expect([nhap.unitCost, nhap.expDate]).toEqual([85000, null]);
    expect(await prisma.ingredientPrice.count({ where: { ingredientId: chanGa } })).toBe(0);
    await svc.create({ kind: 'produce', key: `ingredient:${sot}`, date: '2099-12-18', qty: 2 }, user.id);

    expect(await svc.usagePreview(`product:${mon}`, 20)).toEqual([
      { ingredientId: chanGa, name: `${P} Chân gà`, unit: 'kg', qty: 3 },
      { ingredientId: sot, name: `${P} Nước sốt Thái`, unit: 'lít', qty: 1 },
    ]);
    const nau = await svc.create({ kind: 'produce', key: `product:${mon}`, date: '2099-12-18', qty: 20 }, user.id);
    expect([nau.mfgDate, nau.expDate]).toEqual(['2099-12-18', '2099-12-26']);
    expect(nau.usages.map((u) => [u.ingredientId, u.qty])).toEqual([[chanGa, 3], [sot, 1]]);
    expect((await lastAudit(nau.id)).action).toBe('create');

    // Sửa công thức sau khi nấu: mẻ cũ giữ nguyên lượng trừ.
    await recipes.saveRecipe({ kind: 'product', id: mon }, { yieldQty: 10, lines: [{ ingredientId: chanGa, qty: 1.8 }] }, user.id);
    expect((await prisma.stockUsage.findMany({ where: { entryId: nau.id }, orderBy: { id: 'asc' } })).map((u) => Number(u.qty))).toEqual([3, 1]);

    // Nhập rồi nấu cùng ngày: chân gà còn 2, nước sốt còn 1; nước sốt không bị bung xuống nguyên liệu thô.
    const cg = await svc.detail(`ingredient:${chanGa}`, '2099-12-18');
    expect([cg.qty, cg.usedBy.length]).toEqual([2, 1]);
    expect((await svc.detail(`ingredient:${sot}`, '2099-12-18')).qty).toBe(1);

    // Món chưa có công thức: nấu không trừ gì.
    const banhDuc = await product('Bánh đúc');
    expect((await svc.create({ kind: 'produce', key: `product:${banhDuc}`, date: '2099-12-18', qty: 50 }, user.id)).usages).toEqual([]);

    // Gửi danh sách trừ thì dùng đúng danh sách đó; sửa phiếu thay toàn bộ.
    const nau2 = await svc.create(
      { kind: 'produce', key: `product:${mon}`, date: '2099-12-18', qty: 10, usages: [{ ingredientId: chanGa, qty: 1.6 }] },
      user.id,
    );
    expect(nau2.usages.map((u) => u.qty)).toEqual([1.6]);
    const sua = await svc.update(nau2.id, { qty: 8, usages: [{ ingredientId: chanGa, qty: 1.2 }] }, user.id);
    expect([sua.qty, sua.usages.map((u) => u.qty)]).toEqual([8, [1.2]]);
    const a = await lastAudit(nau2.id);
    expect([a.action, (a.before as { qty: number }).qty, (a.after as { qty: number }).qty]).toEqual(['update', 10, 8]);
  });

  it('lỗi khi ghi phiếu', async () => {
    const sa = await ing('Sả', 'cây');
    const mon = await product('Chân gà sả tắc lỗi');
    const muoi = await ing('Muối', 'kg');
    await expect(svc.create({ kind: 'in', key: `ingredient:${sa}`, qty: 0 }, user.id)).rejects.toThrow('Số lượng phải > 0');
    await expect(svc.create({ kind: 'produce', key: `ingredient:${sa}`, qty: 1 }, user.id)).rejects.toThrow('Nguyên liệu thô chỉ nhập, không nấu');
    await expect(
      svc.create({ kind: 'in', key: `ingredient:${sa}`, qty: 1, mfgDate: '2099-12-18', expDate: '2099-12-17' }, user.id),
    ).rejects.toThrow('HSD phải từ NSX trở đi');
    await expect(svc.create({ kind: 'in', key: `ingredient:${sa}`, qty: 1, unitCost: 0 }, user.id)).rejects.toThrow('Giá nhập phải > 0');
    const lot = await svc.create({ kind: 'in', key: `ingredient:${sa}`, date: '2099-12-18', qty: 10 }, user.id);
    await expect(svc.create({ kind: 'discard', key: `product:${mon}`, lotId: lot.id, qty: 1 }, user.id)).rejects.toThrow('Lô không thuộc mặt hàng này');
    await expect(svc.create({ kind: 'discard', lotId: 999999999, qty: 1 }, user.id)).rejects.toThrow('Không tìm thấy lô');
    await expect(svc.create({ kind: 'in', key: 'product:abc', qty: 1 }, user.id)).rejects.toThrow('Mặt hàng không hợp lệ');
    // Mặt hàng chưa có phiếu không hiện trên màn Kho.
    const list = await svc.list('2099-12-18');
    expect(list.some((x) => x.key === `ingredient:${sa}`)).toBe(true);
    expect(list.some((x) => x.key === `ingredient:${muoi}`)).toBe(false);
  });

  it('FEFO theo đơn: bán lô cũ trước, sửa/huỷ/xoá đơn thì tồn tự đúng, cảnh báo hạn', async () => {
    const mon = await product('Chân gà sả tắc', 8);
    const key = `product:${mon}`;
    const l15 = await svc.create({ kind: 'produce', key, date: '2099-12-14', qty: 6, expDate: '2099-12-22' }, user.id);
    const l18 = await svc.create({ kind: 'produce', key, date: '2099-12-18', qty: 40 }, user.id);
    const o = await order('2099-12-20', mon, 10);
    expect(await remaining(key, '2099-12-20')).toEqual({ [l15.id]: 0, [l18.id]: 36 });

    await orders.update(o.id, { date: '2099-12-20', customerId: custId, version: o.version, items: [{ productId: mon, qty: 4 }] }, user);
    expect(await remaining(key, '2099-12-20')).toEqual({ [l15.id]: 2, [l18.id]: 40 });

    const huy = await order('2099-12-20', mon, 100);
    await prisma.order.update({ where: { id: huy.id }, data: { deliveryStatus: 'cancelled' } });
    const xoa = await order('2099-12-20', mon, 100);
    await prisma.order.update({ where: { id: xoa.id }, data: { deletedAt: new Date() } });
    expect((await svc.list('2099-12-20')).find((x) => x.key === key)?.qty).toBe(42);

    const alerts20 = (await svc.alerts('2099-12-20')).filter((x) => x.key === key);
    expect(alerts20.map((x) => [x.lotId, x.status, x.remaining])).toEqual([[l15.id, 'expiring', 2]]);
    const alerts23 = (await svc.alerts('2099-12-23')).filter((x) => x.key === key);
    expect(alerts23.map((x) => [x.lotId, x.status])).toEqual([[l15.id, 'expired']]);

    // Huỷ cả lô từ cảnh báo → count 0 kèm lý do, hết cảnh báo.
    const h = await svc.create({ kind: 'discard', lotId: l15.id, date: '2099-12-23', all: true, reason: 'expired' }, user.id);
    expect([h.kind, h.qty, h.reason]).toEqual(['count', 0, 'expired']);
    expect((await svc.alerts('2099-12-23')).some((x) => x.lotId === l15.id)).toBe(false);
  });

  it('kiểm kê trả lệch, huỷ một phần, xoá lô xoá luôn phiếu của lô', async () => {
    const mon = await product('Sụn gà', 8);
    const key = `product:${mon}`;
    const lot = await svc.create({ kind: 'produce', key, date: '2099-12-18', qty: 40 }, user.id);
    const kk = await svc.create({ kind: 'count', lotId: lot.id, date: '2099-12-19', qty: 37 }, user.id);
    expect(kk.diff).toBe(-3);
    await svc.create({ kind: 'discard', lotId: lot.id, date: '2099-12-20', qty: 2, reason: 'damaged' }, user.id);
    expect(await remaining(key, '2099-12-20')).toEqual({ [lot.id]: 35 });

    await svc.remove(lot.id, user.id);
    expect(await prisma.stockEntry.count({ where: { OR: [{ id: lot.id }, { lotId: lot.id }], deletedAt: null } })).toBe(0);
    expect((await svc.list('2099-12-20')).some((x) => x.key === key)).toBe(false);
    expect(((await lastAudit(lot.id)).before as { adjustIds: number[] }).adjustIds).toHaveLength(2);
    await expect(svc.remove(lot.id, user.id)).rejects.toThrow('Không tìm thấy phiếu');
  });

  it('Soạn hàng: tồn dùng được và cần nấu thêm', async () => {
    const ngo = await product('Ngô nếp', 1);
    const khoai = await product('Khoai lang');
    const chan = await product('Chân gà Soạn', 8);
    await svc.create({ kind: 'produce', key: `product:${ngo}`, date: '2099-11-18', qty: 40 }, user.id); // HSD 19/11
    await svc.create({ kind: 'produce', key: `product:${ngo}`, date: '2099-11-19', qty: 40 }, user.id); // HSD 20/11
    await order('2099-11-18', ngo, 37);
    await order('2099-11-19', ngo, 34); // hết lô 18/11 (3), lô 19/11 còn 9
    await order('2099-11-20', ngo, 40);
    await svc.create({ kind: 'produce', key: `product:${chan}`, date: '2099-11-14', qty: 30 }, user.id);
    await order('2099-11-15', chan, 22);
    await order('2099-11-20', chan, 25);
    await order('2099-11-20', khoai, 30);

    const rows = Object.fromEntries((await prep.get('2099-11-20')).products.map((p) => [p.productId, [p.qty, p.stock, p.toMake]]));
    expect(rows[ngo]).toEqual([40, 9, 31]);
    expect(rows[chan]).toEqual([25, 8, 17]);
    expect(rows[khoai]).toEqual([30, null, 30]);
  });

  it('hạn dùng mặc định trống thì lô không hết hạn', async () => {
    const muoi = await ing('Muối hạt', 'kg');
    const lot = await svc.create({ kind: 'in', key: `ingredient:${muoi}`, date: '2099-01-01', qty: 1 }, user.id);
    expect(lot.expDate).toBeNull();
    expect((await svc.detail(`ingredient:${muoi}`, '2099-12-31')).lots[0].status).toBe('ok');
  });

  it('nhân viên không thấy giá nhập; chỉ admin xoá phiếu; vai trò khác bị chặn', async () => {
    const thit = await ing('Thịt', 'kg');
    await svc.create({ kind: 'in', key: `ingredient:${thit}`, date: '2099-12-18', qty: 2, unitCost: 100000 }, user.id);
    const ctx = { switchToHttp: () => ({ getRequest: () => ({ user: entry }) }) } as never;
    const data = await svc.detail(`ingredient:${thit}`, '2099-12-18');
    const shown = await lastValueFrom(new HideProfitInterceptor().intercept(ctx, { handle: () => of(data) }));
    expect(JSON.stringify(shown)).not.toMatch(/unitCost/);
    expect((await svc.detail(`ingredient:${thit}`, '2099-12-18')).lots[0].unitCost).toBe(100000);

    const roles = (h: unknown) => new Reflector().getAllAndOverride<string[]>('roles', [h as never, InventoryController]);
    expect(roles(InventoryController.prototype.remove)).toEqual(['admin']);
    expect(roles(InventoryController.prototype.list)).toEqual(['admin', 'entry']);
    expect(roles(InventoryController.prototype.create)).toEqual(['admin', 'entry']);
  });
});
