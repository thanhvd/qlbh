// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { PrismaService } from '../common/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { RecipesService } from '../recipes/recipes.service';
import { PrepController } from './prep.controller';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };
const D = '2099-12-20';

db('danh sách đi chợ (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const events = { emit() {} } as never;
  const orders = new OrdersService(prisma, audit, events, {} as never);
  const recipes = new RecipesService(prisma, audit, events);
  const prep = new PrepController(prisma, {} as never, events, recipes, {} as never);
  const P = 'Zshop';

  const cleanup = async () => {
    await prisma.order.deleteMany({ where: { customer: { name: { startsWith: P } } } });
    await prisma.recipe.deleteMany({ where: { OR: [{ product: { name: { startsWith: P } } }, { ingredient: { name: { startsWith: P } } }] } });
    await prisma.product.deleteMany({ where: { name: { startsWith: P } } });
    await prisma.ingredient.deleteMany({ where: { name: { startsWith: P } } });
    await prisma.customer.deleteMany({ where: { name: { startsWith: P } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('hai món dùng chung nước sốt, đơn huỷ không tính, thiếu giá thì tổng không tính được', async () => {
    const ing = async (name: string, unit: string, kind: 'raw' | 'semi' = 'raw', cost?: number) => {
      const i = await recipes.createIngredient({ name: `${P} ${name}`, unit, kind }, user.id);
      if (cost) await recipes.addPrice(i.id, { effectiveFrom: '2099-12-01', unitCost: cost }, user.id);
      return i.id;
    };
    const product = async (name: string) =>
      (await prisma.product.create({ data: { name: `${P} ${name}`, unit: 'hộp', prices: { create: { effectiveFrom: new Date('2099-12-01'), price: 30000, profit: 10000 } } } })).id;
    const chanGa = await ing('Chân gà', 'kg', 'raw', 80000);
    const sunGa = await ing('Sụn gà', 'kg', 'raw', 120000);
    const tac = await ing('Tắc', 'kg', 'raw', 40000);
    const duong = await ing('Đường', 'kg');
    const sot = await ing('Nước sốt tắc', 'lít', 'semi');
    await recipes.saveRecipe({ kind: 'ingredient', id: sot }, { yieldQty: 2, lines: [{ ingredientId: tac, qty: 0.5 }, { ingredientId: duong, qty: 0.3 }] }, user.id);
    const m1 = await product('Chân gà sả tắc');
    const m2 = await product('Sụn gà sốt tắc');
    const ngo = await product('Ngô nếp');
    await recipes.saveRecipe({ kind: 'product', id: m1 }, { yieldQty: 8, lines: [{ ingredientId: chanGa, qty: 2 }, { ingredientId: sot, qty: 0.4 }] }, user.id);
    await recipes.saveRecipe({ kind: 'product', id: m2 }, { yieldQty: 5, lines: [{ ingredientId: sunGa, qty: 1 }, { ingredientId: sot, qty: 0.3 }] }, user.id);

    const cust = (await prisma.customer.create({ data: { name: `${P} khách` } })).id;
    await orders.create({ date: D, customerId: cust, items: [{ productId: m1, qty: 10 }, { productId: ngo, qty: 4 }] }, user);
    await orders.create({ date: D, customerId: cust, items: [{ productId: m1, qty: 6 }, { productId: m2, qty: 5 }] }, user);
    const huy = await orders.create({ date: D, customerId: cust, items: [{ productId: m1, qty: 100 }] }, user);
    await prisma.order.update({ where: { id: huy.id }, data: { deliveryStatus: 'cancelled' } });

    const s = await prep.shopping(D);
    expect(s.semi).toEqual([{ ingredientId: sot, name: `${P} Nước sốt tắc`, unit: 'lít', qty: 1.1 }]);
    expect(Object.fromEntries(s.raw.map((x) => [x.name.slice(P.length + 1), [x.qty, x.lineCost]]))).toEqual({
      'Chân gà': [4, 320000],
      'Sụn gà': [1, 120000],
      'Tắc': [0.275, 11000],
      'Đường': [0.165, null],
    });
    expect(s.noRecipe).toEqual([{ key: `product:${ngo}`, name: `${P} Ngô nếp`, unit: 'hộp', qty: 4 }]);
    // Đường chưa có giá → tổng không tính được.
    expect(s.totalCost).toBeNull();
    expect(s.missingCost).toEqual([`${P} Đường`]);

    await recipes.addPrice(duong, { effectiveFrom: '2099-12-01', unitCost: 20000 }, user.id);
    expect((await prep.shopping(D)).totalCost).toBe(320000 + 120000 + 11000 + 3300);
  });
});
