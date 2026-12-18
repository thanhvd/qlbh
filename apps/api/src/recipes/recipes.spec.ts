// Test chạm DB thật (Postgres dev ở apps/api/.env). Không có DATABASE_URL (CI) thì bỏ qua.
import { existsSync } from 'fs';
import { lastValueFrom, of } from 'rxjs';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth';
import { HideProfitInterceptor } from '../common/hide-profit.interceptor';
import { PrismaService } from '../common/prisma.service';
import { RecipesService } from './recipes.service';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const db = process.env.DATABASE_URL ? describe : describe.skip;
const user: AuthUser = { id: 0, name: 'test', phone: 'test', roles: ['admin'], shipperId: null };
const entry: AuthUser = { ...user, roles: ['entry'] };
const D = '2099-12-20';

db('nguyên liệu, giá nguyên liệu, công thức (DB)', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const svc = new RecipesService(prisma, audit, { emit() {} } as never);
  const P = 'Zrec';
  const lastAudit = (entity: string, entityId: string | number) =>
    prisma.auditLog.findFirstOrThrow({ where: { entity, entityId: String(entityId) }, orderBy: { id: 'desc' } });

  const cleanup = async () => {
    await prisma.recipe.deleteMany({ where: { OR: [{ product: { name: { startsWith: P } } }, { ingredient: { name: { startsWith: P } } }] } });
    await prisma.ingredient.deleteMany({ where: { name: { startsWith: P } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: P } } });
  };
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  const ing = async (name: string, unit: string, kind: 'raw' | 'semi' = 'raw', cost?: number) => {
    const i = await svc.createIngredient({ name: `${P} ${name}`, unit, kind }, user.id);
    if (cost) await svc.addPrice(i.id, { effectiveFrom: '2099-12-01', unitCost: cost }, user.id);
    return i.id;
  };
  const product = async (name: string, unit = 'hộp') => (await prisma.product.create({ data: { name: `${P} ${name}`, unit } })).id;

  it('nguyên liệu: trùng tên, xoá mềm, thêm lại tên đã xoá', async () => {
    await ing('Sả', 'cây');
    await expect(svc.createIngredient({ name: `  ${P} sả `, unit: 'cây' }, user.id)).rejects.toThrow(`Đã có nguyên liệu "${P} Sả"`);
    const r = await ing('Riềng', 'kg');
    await svc.deleteIngredient(r, user.id);
    expect((await prisma.ingredient.findUniqueOrThrow({ where: { id: r } })).deletedAt).not.toBeNull();
    expect((await svc.listIngredients()).some((x) => x.id === r)).toBe(false);
    expect((await lastAudit('ingredient', r)).action).toBe('delete');
    await ing('Riềng', 'kg');
  });

  it('giá nguyên liệu: trùng ngày, bán thành phẩm, giá 0, xoá mềm', async () => {
    const cg = await ing('Chân gà giá', 'kg', 'raw', 80000);
    await svc.addPrice(cg, { effectiveFrom: '2099-12-15', unitCost: 90000 }, user.id);
    await expect(svc.addPrice(cg, { effectiveFrom: '2099-12-15', unitCost: 1 }, user.id)).rejects.toThrow('Đã có giá cùng nguyên liệu, cùng ngày áp dụng');
    await expect(svc.addPrice(cg, { effectiveFrom: '2099-12-16', unitCost: 0 }, user.id)).rejects.toThrow('Giá phải > 0');
    const sot = await ing('Sốt giá', 'lít', 'semi');
    await expect(svc.addPrice(sot, { unitCost: 1000 }, user.id)).rejects.toThrow('Bán thành phẩm lấy giá từ công thức');

    expect((await svc.listIngredients('2099-12-14')).find((x) => x.id === cg)?.unitCost).toBe(80000);
    const detail = await svc.ingredientDetail(cg);
    expect(detail.prices.map((p) => p.unitCost)).toEqual([90000, 80000]);
    await svc.deletePrice(detail.prices[0].id, user.id);
    expect((await lastAudit('ingredientPrice', detail.prices[0].id)).action).toBe('delete');
    expect((await svc.listIngredients('2099-12-20')).find((x) => x.id === cg)?.unitCost).toBe(80000);
    await expect(svc.deletePrice(detail.prices[0].id, user.id)).rejects.toThrow('Không tìm thấy mức giá');
    // Thêm lại cùng ngày sau khi xoá được.
    await svc.addPrice(cg, { effectiveFrom: '2099-12-15', unitCost: 95000 }, user.id);
  });

  it('công thức lồng: giá vốn, lưu lại, kiểm tra, vòng tròn, chặn xoá nguyên liệu đang dùng, audit', async () => {
    const chanGa = await ing('Chân gà', 'kg', 'raw', 80000);
    const tac = await ing('Tắc', 'kg', 'raw', 40000);
    const duong = await ing('Đường', 'kg', 'raw', 20000);
    const sa = await ing('Sả cây', 'cây');
    const sot = await ing('Nước sốt tắc', 'lít', 'semi');
    const mon = await product('Chân gà sả tắc');

    await svc.saveRecipe({ kind: 'ingredient', id: sot }, { yieldQty: 2, lines: [{ ingredientId: tac, qty: 0.5 }, { ingredientId: duong, qty: 0.3 }] }, user.id);
    await svc.saveRecipe(
      { kind: 'product', id: mon },
      { yieldQty: 8, prepNote: 'rửa, chặt móng', lines: [{ ingredientId: chanGa, qty: 2 }, { ingredientId: sa, qty: 10 }, { ingredientId: sot, qty: 0.4 }] },
      user.id,
    );
    const saved = await svc.getRecipe({ kind: 'product', id: mon }, D);
    expect(saved!.yieldQty).toBe(8);
    expect(saved!.prepNote).toBe('rửa, chặt móng');
    expect(saved!.lines.map((l) => [l.name, l.qty])).toEqual([[`${P} Chân gà`, 2], [`${P} Sả cây`, 10], [`${P} Nước sốt tắc`, 0.4]]);
    // Sả chưa có giá → không tính được.
    expect(saved!.unitCost).toBeNull();
    expect(saved!.missingCost).toEqual([`${P} Sả cây`]);

    // Lưu lại thay toàn bộ dòng; bỏ sả → 20.650đ/hộp.
    const two = await svc.saveRecipe({ kind: 'product', id: mon }, { yieldQty: 8, lines: [{ ingredientId: chanGa, qty: 2 }, { ingredientId: sot, qty: 0.4 }] }, user.id);
    expect(two!.lines).toHaveLength(2);
    expect((await svc.getRecipe({ kind: 'product', id: mon }, D))!.unitCost).toBe(20650);
    expect(await svc.productCost(mon, D)).toEqual({ unitCost: 20650, missingCost: [], hasRecipe: true });
    expect((await svc.productCosts(D))[mon]).toBe(20650);

    // Audit lưu công thức giữ trước/sau.
    const log = await lastAudit('recipe', `product:${mon}`);
    expect(log.action).toBe('save');
    expect((log.before as { lines: unknown[] }).lines).toHaveLength(3);
    expect((log.after as { lines: unknown[] }).lines).toHaveLength(2);

    // Kiểm tra dữ liệu.
    const o = { kind: 'product' as const, id: mon };
    await expect(svc.saveRecipe(o, { yieldQty: 0, lines: [{ ingredientId: tac, qty: 1 }] }, user.id)).rejects.toThrow('Sản lượng mẻ phải > 0');
    await expect(svc.saveRecipe(o, { yieldQty: 1, lines: [] }, user.id)).rejects.toThrow('Công thức cần ít nhất một nguyên liệu');
    await expect(svc.saveRecipe(o, { yieldQty: 1, lines: [{ ingredientId: tac, qty: 0 }] }, user.id)).rejects.toThrow('Số lượng phải > 0');
    await expect(svc.saveRecipe(o, { yieldQty: 1, lines: [{ ingredientId: sa, qty: 1 }, { ingredientId: sa, qty: 2 }] }, user.id)).rejects.toThrow(`Nguyên liệu ${P} Sả cây bị lặp`);
    await expect(svc.saveRecipe(o, { yieldQty: 1, lines: [{ ingredientId: 999999, qty: 1 }] }, user.id)).rejects.toThrow('Không tìm thấy nguyên liệu');
    await expect(svc.saveRecipe({ kind: 'ingredient', id: tac }, { yieldQty: 1, lines: [{ ingredientId: duong, qty: 1 }] }, user.id)).rejects.toThrow('Nguyên liệu thô không có công thức');

    // Vòng tròn: Sốt A dùng Sốt B, lưu Sốt B dùng Sốt A → lỗi, Sốt B giữ nguyên.
    const a = await ing('Sốt A', 'lít', 'semi');
    const b = await ing('Sốt B', 'lít', 'semi');
    await svc.saveRecipe({ kind: 'ingredient', id: b }, { yieldQty: 1, lines: [{ ingredientId: tac, qty: 1 }] }, user.id);
    await svc.saveRecipe({ kind: 'ingredient', id: a }, { yieldQty: 1, lines: [{ ingredientId: b, qty: 1 }] }, user.id);
    await expect(svc.saveRecipe({ kind: 'ingredient', id: b }, { yieldQty: 1, lines: [{ ingredientId: a, qty: 1 }] }, user.id)).rejects.toThrow(
      `Công thức vòng tròn: ${P} Sốt B → ${P} Sốt A → ${P} Sốt B`,
    );
    await expect(svc.saveRecipe({ kind: 'ingredient', id: b }, { yieldQty: 1, lines: [{ ingredientId: b, qty: 1 }] }, user.id)).rejects.toThrow('không dùng được chính nó');
    expect((await svc.getRecipe({ kind: 'ingredient', id: b }))!.lines.map((l) => l.ingredientId)).toEqual([tac]);

    // Xoá nguyên liệu đang dùng → lỗi liệt kê; xoá bán thành phẩm không ai dùng → công thức của nó cũng mất.
    await expect(svc.deleteIngredient(tac, user.id)).rejects.toThrow(`Nguyên liệu đang dùng trong: ${P} Nước sốt tắc, ${P} Sốt B`);
    await svc.deleteIngredient(a, user.id);
    expect(await prisma.recipe.findFirst({ where: { ingredientId: a } })).toBeNull();

    // Bỏ công thức món.
    await svc.deleteRecipe(o, user.id);
    expect(await svc.getRecipe(o)).toBeNull();
    expect((await lastAudit('recipe', `product:${mon}`)).action).toBe('delete');
    await expect(svc.deleteRecipe(o, user.id)).rejects.toThrow('Chưa có công thức');
  });

  it('nhân viên không nhận được tiền trong nguyên liệu và công thức', async () => {
    const thit = await ing('Thịt', 'kg', 'raw', 100000);
    const mon = await product('Thịt rang');
    await svc.saveRecipe({ kind: 'product', id: mon }, { yieldQty: 4, cookNote: 'rang lửa nhỏ', lines: [{ ingredientId: thit, qty: 1 }] }, user.id);
    const asEntry = (data: unknown) => {
      const ctx = { switchToHttp: () => ({ getRequest: () => ({ user: entry }) }) } as never;
      return lastValueFrom(new HideProfitInterceptor().intercept(ctx, { handle: () => of(data) }));
    };
    const shown = JSON.stringify([await asEntry(await svc.listIngredients()), await asEntry(await svc.getRecipe({ kind: 'product', id: mon }))]);
    expect(shown).not.toMatch(/cost/i);
    const recipe = (await asEntry(await svc.getRecipe({ kind: 'product', id: mon }))) as { yieldQty: number; cookNote: string; lines: { qty: number }[] };
    expect([recipe.yieldQty, recipe.cookNote, recipe.lines[0].qty]).toEqual([4, 'rang lửa nhỏ', 1]);
    // Admin vẫn thấy: 100.000 / 4.
    expect((await svc.getRecipe({ kind: 'product', id: mon }, D))!.unitCost).toBe(25000);
  });
});
