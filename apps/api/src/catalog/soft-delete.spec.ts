// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { CustomersController } from '../customers/customers.controller';
import { OrdersService } from '../orders/orders.service';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { InventoryService } from '../inventory/inventory.service';
import { UpdateIngredientDto } from '../recipes/recipes.controller';
import { UpdateProductDto } from './catalog.controller';
import { CatalogService } from './catalog.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };

db('xoá mềm mức giá, món, khách; nhật ký giữ dữ liệu cũ (#37, DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const catalog = new CatalogService(prisma, audit, events);
  const customers = new CustomersController(prisma, audit, events);
  const lastAudit = (entity: string, entityId: string | number) =>
    prisma.auditLog.findFirstOrThrow({ where: { entity, entityId: String(entityId) }, orderBy: { id: 'desc' } });

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: 'Zharden' } } } });
    await prisma.stockEntry.deleteMany({ where: { product: { name: { startsWith: 'Zharden' } } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: 'Zharden' } } });
    await prisma.ingredient.deleteMany({ where: { name: { startsWith: 'Zharden' } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: 'Zharden' } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  const product = async (name: string, prices: { from: string; price: number }[]) =>
    (await prisma.product.create({ data: { name, prices: { create: prices.map((p) => ({ effectiveFrom: new Date(p.from), price: p.price, profit: 1000 })) } } })).id;

  it('xoá mức giá: còn trong DB, bỏ khỏi lịch sử/tra giá, thêm lại cùng ngày được, xoá lần hai 404', async () => {
    const id = await product('Zharden giá', [{ from: '2099-11-01', price: 12000 }, { from: '2099-11-15', price: 14000 }]);
    const p14 = (await prisma.price.findFirstOrThrow({ where: { productId: id, price: 14000 } })).id;
    await catalog.deletePrice(p14, user.id);
    expect((await prisma.price.findUniqueOrThrow({ where: { id: p14 } })).deletedAt).not.toBeNull();
    expect((await catalog.detail(id)).prices.map((p) => p.price)).toEqual([12000]);
    expect((await lastAudit('price', p14)).action).toBe('delete');
    expect((await catalog.list('2099-11-20', true)).find((p) => p.id === id)?.price).toBe(12000);
    await expect(catalog.deletePrice(p14, user.id)).rejects.toThrow('Không tìm thấy mức giá');

    await catalog.addPrice(id, { effectiveFrom: '2099-11-15', price: 15000, profit: 1000 }, user.id);
    expect((await catalog.list('2099-11-20', true)).find((p) => p.id === id)?.price).toBe(15000);
  });

  it('ghép món: giá trùng ngày xoá mềm, món bị ghép xoá mềm, nhật ký có dòng đơn đã chuyển', async () => {
    const keep = await product('Zharden A', [{ from: '2099-11-01', price: 10000 }]);
    const merge = await product('Zharden B', [{ from: '2099-11-01', price: 11000 }, { from: '2099-11-10', price: 12000 }]);
    const cust = (await prisma.customer.create({ data: { name: 'Zharden khách món' } })).id;
    const o = await orders.create({ date: '2099-11-12', customerId: cust, items: [{ productId: merge, qty: 2 }] }, user);

    await catalog.merge(keep, merge, user.id);
    const prices = await prisma.price.findMany({ where: { productId: { in: [keep, merge] } }, orderBy: { id: 'asc' } });
    expect(prices.map((p) => [p.productId === keep ? 'A' : 'B', p.price, !!p.deletedAt])).toEqual([
      ['A', 10000, false],
      ['B', 11000, true],
      ['A', 12000, false],
    ]);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: merge } })).deletedAt).not.toBeNull();
    expect((await catalog.list(undefined, true)).some((p) => p.id === merge)).toBe(false);
    await expect(catalog.detail(merge)).rejects.toThrow('Không tìm thấy món');
    await expect(catalog.merge(keep, merge, user.id)).rejects.toThrow('Không tìm thấy món');
    expect((await lastAudit('product', merge)).after).toEqual({ keepId: keep, orderItemIds: [o.items[0].id] });
    expect((await orders.one(o.id)).items[0].productId).toBe(keep);

    // Món đã ghép không chọn được khi nhập đơn; tạo món trùng tên món đã ghép thì được.
    await expect(orders.create({ date: '2099-11-12', customerId: cust, items: [{ productId: merge, qty: 1 }] }, user)).rejects.toThrow('không tồn tại');
    await catalog.create({ name: 'Zharden B', price: 1000, profit: 100 }, user.id);
  });

  it('ghép món: công thức chuyển sang món chưa có công thức, ngược lại bị xoá', async () => {
    const ing = (await prisma.ingredient.create({ data: { name: 'Zharden nguyên liệu', unit: 'kg' } })).id;
    const recipe = (productId: number, qty: number) =>
      prisma.recipe.create({ data: { productId, yieldQty: 1, lines: { create: { ingredientId: ing, qty } } } });
    const a = await product('Zharden CT A', [{ from: '2099-11-01', price: 1000 }]);
    const b = await product('Zharden CT B', [{ from: '2099-11-01', price: 1000 }]);
    await recipe(b, 2);
    await catalog.merge(a, b, user.id);
    const moved = await prisma.recipe.findUniqueOrThrow({ where: { productId: a }, include: { lines: true } });
    expect(Number(moved.lines[0].qty)).toBe(2);

    const c = await product('Zharden CT C', [{ from: '2099-11-01', price: 1000 }]);
    await recipe(c, 3);
    await catalog.merge(a, c, user.id);
    expect(Number((await prisma.recipe.findUniqueOrThrow({ where: { productId: a }, include: { lines: true } })).lines[0].qty)).toBe(2);
    expect(await prisma.recipe.findUnique({ where: { productId: c } })).toBeNull();
  });

  it('ghép món có tồn kho: lô của món bị ghép chuyển sang món giữ lại', async () => {
    const stock = new InventoryService(prisma, audit, events);
    const a = await product('Zharden kho A', [{ from: '2099-11-01', price: 1000 }]);
    const b = await product('Zharden kho B', [{ from: '2099-11-01', price: 1000 }]);
    await stock.create({ kind: 'produce', key: `product:${a}`, date: '2099-11-01', qty: 5 }, user.id);
    await stock.create({ kind: 'produce', key: `product:${b}`, date: '2099-11-01', qty: 10 }, user.id);
    await catalog.merge(a, b, user.id);
    const list = await stock.list('2099-11-01');
    expect(list.find((x) => x.key === `product:${a}`)?.qty).toBe(15);
    expect(list.some((x) => x.key === `product:${b}`)).toBe(false);
  });

  it('hạn dùng mặc định: đọc lại được, âm thì bị 400', async () => {
    const id = await product('Zharden hạn dùng', [{ from: '2099-11-01', price: 1000 }]);
    expect((await catalog.update(id, { shelfLifeDays: 8 }, user.id)).shelfLifeDays).toBe(8);
    expect((await catalog.update(id, { shelfLifeDays: null }, user.id)).shelfLifeDays).toBeNull();
    const errs = (dto: object, cls: new () => object) => validate(plainToInstance(cls, dto));
    expect(await errs({ shelfLifeDays: -1 }, UpdateProductDto)).toHaveLength(1);
    expect(await errs({ shelfLifeDays: 1.5 }, UpdateIngredientDto)).toHaveLength(1);
    expect(await errs({ shelfLifeDays: 8 }, UpdateIngredientDto)).toHaveLength(0);
  });

  it('cập nhật lại giá: nhật ký giữ đơn giá và lãi cũ của từng dòng', async () => {
    const id = await product('Zharden reprice', [{ from: '2099-11-01', price: 14000 }]);
    const cust = (await prisma.customer.create({ data: { name: 'Zharden khách giá' } })).id;
    const o = await orders.create({ date: '2099-11-05', customerId: cust, items: [{ productId: id, qty: 1 }] }, user);
    await catalog.addPrice(id, { effectiveFrom: '2099-11-03', price: 15000, profit: 6000, repriceOrders: true }, user.id);
    const log = await lastAudit('orderItem', o.items[0].id);
    expect([log.action, log.before, log.after]).toEqual([
      'reprice',
      [{ id: o.items[0].id, orderId: o.id, unitPrice: 14000, unitProfit: 1000 }],
      { unitPrice: 15000, unitProfit: 6000 },
    ]);
  });

  it('ghép khách: khách bị gộp xoá mềm, nhật ký có đơn đã chuyển, không sửa/chọn/ghép lại được', async () => {
    const id = await product('Zharden món khách', [{ from: '2099-11-01', price: 1000 }]);
    const keep = await customers.create({ name: 'Zharden Lan' }, user);
    const merged = await customers.create({ name: 'Zharden Lan 2', phone: '0912' }, user);
    const o = await orders.create({ date: '2099-11-05', customerId: merged.id, items: [{ productId: id, qty: 1 }] }, user);

    await customers.merge({ keepId: keep.id, mergeId: merged.id }, user);
    expect((await customers.list('1')).some((c) => c.id === merged.id)).toBe(false);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: merged.id } })).deletedAt).not.toBeNull();
    expect((await lastAudit('customer', merged.id)).after).toEqual({ keepId: keep.id, orderIds: [o.id] });
    expect((await orders.one(o.id)).customerId).toBe(keep.id);

    await expect(customers.merge({ keepId: keep.id, mergeId: merged.id }, user)).rejects.toThrow('Không tìm thấy khách');
    await expect(customers.update(merged.id, { note: 'x' }, user)).rejects.toThrow('Không tìm thấy khách');
    await expect(customers.lastOrder(merged.id)).rejects.toThrow('Không tìm thấy khách');
    await expect(orders.create({ date: '2099-11-05', customerId: merged.id, items: [{ productId: id, qty: 1 }] }, user)).rejects.toThrow('Không tìm thấy khách');
  });
});
