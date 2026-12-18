import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  Demand,
  expandDemand,
  findCycle,
  IngredientDetail,
  IngredientView,
  productKey,
  RecipeGraph,
  RecipeInput,
  recipeUnitCost,
  RecipeView,
  resolveIngredientCost,
  semiKey,
  ShoppingView,
  todayVN,
} from '@qlbh/shared';
import { AuditService } from '../common/audit.service';
import { EventsGateway } from '../common/events.gateway';
import { isoDate, PrismaService, toDate } from '../common/prisma.service';

const LIVE = { deletedAt: null };
type Db = Prisma.TransactionClient;
export type RecipeOwner = { kind: 'product' | 'ingredient'; id: number };

const ownerKey = (o: RecipeOwner) => (o.kind === 'product' ? productKey(o.id) : semiKey(o.id));
const ownerWhere = (o: RecipeOwner) => (o.kind === 'product' ? { productId: o.id } : { ingredientId: o.id });
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'vi');

export interface IngredientInput {
  name: string;
  unit: string;
  kind?: 'raw' | 'semi';
  note?: string | null;
  shelfLifeDays?: number | null;
}

@Injectable()
export class RecipesService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsGateway,
  ) {}

  /** Nạp mọi nguyên liệu, giá, công thức chưa xoá để tính trong bộ nhớ (vài chục món). */
  // ponytail: nạp lại cả graph mỗi request; cache theo sự kiện `catalog` nếu số công thức lên hàng nghìn.
  async loadGraph(db: Db = this.prisma): Promise<RecipeGraph> {
    const [ings, prices, recipes] = await Promise.all([
      db.ingredient.findMany({ where: LIVE }),
      db.ingredientPrice.findMany({ where: LIVE }),
      db.recipe.findMany({
        where: { OR: [{ product: { is: LIVE } }, { ingredient: { is: LIVE } }] },
        include: { lines: true },
      }),
    ]);
    return {
      ingredients: Object.fromEntries(ings.map((i) => [i.id, { id: i.id, name: i.name, unit: i.unit, kind: i.kind as 'raw' | 'semi' }])),
      prices: prices.map((p) => ({ ingredientId: p.ingredientId, effectiveFrom: isoDate(p.effectiveFrom)!, unitCost: p.unitCost })),
      recipes: Object.fromEntries(
        recipes.map((r) => [
          r.productId != null ? productKey(r.productId) : semiKey(r.ingredientId!),
          { yieldQty: Number(r.yieldQty), lines: r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: Number(l.qty) })) },
        ]),
      ),
    };
  }

  // ---------- Nguyên liệu ----------

  async listIngredients(date = todayVN()): Promise<IngredientView[]> {
    const [g, notes] = await Promise.all([this.loadGraph(), this.prisma.ingredient.findMany({ where: LIVE, select: { id: true, note: true, shelfLifeDays: true } })]);
    const extra = new Map(notes.map((n) => [n.id, n]));
    return Object.values(g.ingredients)
      .map((i) => ({ ...this.ingredientView(g, i.id, date), note: extra.get(i.id)?.note ?? null, shelfLifeDays: extra.get(i.id)?.shelfLifeDays ?? null }))
      .sort(byName);
  }

  private ingredientView(g: RecipeGraph, id: number, date: string): IngredientView {
    const i = g.ingredients[id];
    const hasRecipe = i.kind === 'semi' && !!g.recipes[semiKey(id)];
    const unitCost = i.kind === 'raw' ? resolveIngredientCost(g.prices, id, date) : (recipeUnitCost(g, semiKey(id), date)?.unitCost ?? null);
    return { id, name: i.name, unit: i.unit, kind: i.kind, note: null, hasRecipe, shelfLifeDays: null, unitCost };
  }

  async ingredientDetail(id: number): Promise<IngredientDetail> {
    const i = await this.prisma.ingredient.findFirst({
      where: { id, ...LIVE },
      include: { prices: { where: LIVE, orderBy: { effectiveFrom: 'desc' } } },
    });
    if (!i) throw new NotFoundException('Không tìm thấy nguyên liệu');
    const g = await this.loadGraph();
    return {
      ...this.ingredientView(g, id, todayVN()),
      note: i.note,
      shelfLifeDays: i.shelfLifeDays,
      prices: i.prices.map((p) => ({ id: p.id, effectiveFrom: isoDate(p.effectiveFrom)!, unitCost: p.unitCost, createdAt: p.createdAt.toISOString() })),
      usedIn: await this.usedIn(id),
    };
  }

  /** Tên các món / bán thành phẩm (chưa xoá) có công thức dùng nguyên liệu này. */
  private async usedIn(ingredientId: number, db: Db = this.prisma) {
    const lines = await db.recipeLine.findMany({
      where: { ingredientId },
      include: { recipe: { include: { product: true, ingredient: true } } },
    });
    const names = lines.map((l) => l.recipe.product ?? l.recipe.ingredient).filter((o) => o && !o.deletedAt).map((o) => o!.name);
    return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'vi'));
  }

  private async assertUniqueName(name: string, exceptId?: number) {
    const dup = await this.prisma.ingredient.findFirst({
      where: { ...LIVE, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (dup) throw new BadRequestException(`Đã có nguyên liệu "${dup.name}"`);
  }

  async createIngredient(data: IngredientInput, userId: number) {
    const name = data.name.trim();
    const unit = data.unit.trim();
    if (!name || !unit) throw new BadRequestException('Cần tên và đơn vị nguyên liệu');
    await this.assertUniqueName(name);
    const i = await this.prisma.ingredient.create({ data: { name, unit, kind: data.kind ?? 'raw', note: data.note || null } });
    await this.audit.log(userId, 'ingredient', i.id, 'create', null, data);
    this.events.emit('catalog');
    return this.ingredientDetail(i.id);
  }

  /** Sửa tên, đơn vị, ghi chú. Loại (thô / bán thành phẩm) không đổi được. */
  async updateIngredient(id: number, data: Partial<Omit<IngredientInput, 'kind'>>, userId: number) {
    const before = await this.prisma.ingredient.findFirst({ where: { id, ...LIVE } });
    if (!before) throw new NotFoundException('Không tìm thấy nguyên liệu');
    const patch: Prisma.IngredientUpdateInput = {};
    if (data.name !== undefined) {
      patch.name = data.name.trim();
      if (!patch.name) throw new BadRequestException('Cần tên nguyên liệu');
      await this.assertUniqueName(patch.name, id);
    }
    if (data.unit !== undefined) {
      patch.unit = data.unit.trim();
      if (!patch.unit) throw new BadRequestException('Cần đơn vị nguyên liệu');
    }
    if (data.note !== undefined) patch.note = data.note || null;
    if (data.shelfLifeDays !== undefined) patch.shelfLifeDays = data.shelfLifeDays;
    const after = await this.prisma.ingredient.update({ where: { id }, data: patch });
    await this.audit.log(userId, 'ingredient', id, 'update', before, after);
    this.events.emit('catalog');
    return this.ingredientDetail(id);
  }

  /** Xoá mềm; chặn khi còn nằm trong công thức. Bán thành phẩm: xoá luôn công thức của nó. */
  async deleteIngredient(id: number, userId: number) {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.ingredient.findFirst({ where: { id, ...LIVE }, include: { recipe: { include: { lines: true } } } });
      if (!before) throw new NotFoundException('Không tìm thấy nguyên liệu');
      const used = await this.usedIn(id, tx);
      if (used.length) throw new BadRequestException(`Nguyên liệu đang dùng trong: ${used.join(', ')}`);
      await tx.recipe.deleteMany({ where: { ingredientId: id } });
      await tx.ingredient.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.log(userId, 'ingredient', id, 'delete', before, null, tx);
    });
    this.events.emit('catalog');
    return { ok: true };
  }

  // ---------- Giá nguyên liệu ----------

  async addPrice(ingredientId: number, input: { effectiveFrom?: string; unitCost: number }, userId: number) {
    const i = await this.prisma.ingredient.findFirst({ where: { id: ingredientId, ...LIVE } });
    if (!i) throw new NotFoundException('Không tìm thấy nguyên liệu');
    if (i.kind === 'semi') throw new BadRequestException('Bán thành phẩm lấy giá từ công thức');
    if (!(input.unitCost > 0)) throw new BadRequestException('Giá phải > 0');
    const effectiveFrom = toDate(input.effectiveFrom ?? todayVN());
    await this.prisma.$transaction(async (tx) => {
      if (await tx.ingredientPrice.findFirst({ where: { ingredientId, effectiveFrom, ...LIVE } })) {
        throw new BadRequestException('Đã có giá cùng nguyên liệu, cùng ngày áp dụng');
      }
      const p = await tx.ingredientPrice.create({ data: { ingredientId, effectiveFrom, unitCost: input.unitCost, createdById: userId } });
      await this.audit.log(userId, 'ingredientPrice', p.id, 'create', null, p, tx);
    });
    this.events.emit('catalog');
    return this.ingredientDetail(ingredientId);
  }

  async deletePrice(priceId: number, userId: number) {
    const p = await this.prisma.ingredientPrice.findFirst({ where: { id: priceId, ...LIVE } });
    if (!p) throw new NotFoundException('Không tìm thấy mức giá');
    await this.prisma.$transaction(async (tx) => {
      await tx.ingredientPrice.update({ where: { id: priceId }, data: { deletedAt: new Date() } });
      await this.audit.log(userId, 'ingredientPrice', priceId, 'delete', p, null, tx);
    });
    this.events.emit('catalog');
    return this.ingredientDetail(p.ingredientId);
  }

  // ---------- Công thức ----------

  /** Món hoặc bán thành phẩm chưa xoá; nguyên liệu thô không có công thức. */
  private async assertOwner(o: RecipeOwner, db: Db = this.prisma) {
    if (o.kind === 'product') {
      if (!(await db.product.findFirst({ where: { id: o.id, ...LIVE } }))) throw new NotFoundException('Không tìm thấy món');
      return;
    }
    const i = await db.ingredient.findFirst({ where: { id: o.id, ...LIVE } });
    if (!i) throw new NotFoundException('Không tìm thấy nguyên liệu');
    if (i.kind !== 'semi') throw new BadRequestException('Nguyên liệu thô không có công thức');
  }

  private async snapshot(o: RecipeOwner, db: Db = this.prisma) {
    const r = await db.recipe.findFirst({ where: ownerWhere(o), include: { lines: { orderBy: { sortOrder: 'asc' } } } });
    return (
      r && {
        yieldQty: Number(r.yieldQty),
        prepNote: r.prepNote,
        processNote: r.processNote,
        cookNote: r.cookNote,
        lines: r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: Number(l.qty) })),
      }
    );
  }

  /** Công thức kèm giá vốn tại `date`; null nếu chưa có. */
  async getRecipe(o: RecipeOwner, date = todayVN()): Promise<RecipeView | null> {
    await this.assertOwner(o);
    const r = await this.snapshot(o);
    if (!r) return null;
    const g = await this.loadGraph();
    const cost = recipeUnitCost(g, ownerKey(o), date)!;
    return {
      ...r,
      lines: r.lines.map((l, idx) => {
        const i = g.ingredients[l.ingredientId];
        return { ...l, name: i?.name ?? `#${l.ingredientId}`, unit: i?.unit ?? '', kind: i?.kind ?? 'raw', unitCost: cost.lines[idx].unitCost, lineCost: cost.lines[idx].lineCost };
      }),
      unitCost: cost.unitCost,
      missingCost: cost.missingCost,
    };
  }

  async saveRecipe(o: RecipeOwner, input: RecipeInput, userId: number) {
    if (!(Math.round(input.yieldQty * 1000) > 0)) throw new BadRequestException('Sản lượng mẻ phải > 0');
    if (!input.lines?.length) throw new BadRequestException('Công thức cần ít nhất một nguyên liệu');
    await this.prisma.$transaction(async (tx) => {
      await this.assertOwner(o, tx);
      const g = await this.loadGraph(tx);
      const seen = new Set<number>();
      for (const l of input.lines) {
        const i = g.ingredients[l.ingredientId];
        if (!i) throw new BadRequestException('Không tìm thấy nguyên liệu');
        if (!(Math.round(l.qty * 1000) > 0)) throw new BadRequestException(`Số lượng phải > 0 (${i.name})`);
        if (seen.has(i.id)) throw new BadRequestException(`Nguyên liệu ${i.name} bị lặp`);
        seen.add(i.id);
        if (o.kind === 'ingredient' && i.id === o.id) throw new BadRequestException(`${i.name} không dùng được chính nó`);
      }
      if (o.kind === 'ingredient') {
        const cycle = findCycle(g, o.id, input.lines);
        if (cycle) throw new BadRequestException(`Công thức vòng tròn: ${cycle.join(' → ')}`);
      }
      const before = await this.snapshot(o, tx);
      const data = {
        yieldQty: input.yieldQty,
        prepNote: input.prepNote || null,
        processNote: input.processNote || null,
        cookNote: input.cookNote || null,
      };
      const r = await tx.recipe.upsert({ where: ownerWhere(o) as Prisma.RecipeWhereUniqueInput, create: { ...ownerWhere(o), ...data }, update: data });
      await tx.recipeLine.deleteMany({ where: { recipeId: r.id } });
      await tx.recipeLine.createMany({
        data: input.lines.map((l, idx) => ({ recipeId: r.id, ingredientId: l.ingredientId, qty: l.qty, sortOrder: idx })),
      });
      await this.audit.log(userId, 'recipe', ownerKey(o), 'save', before, await this.snapshot(o, tx), tx);
    });
    this.events.emit('catalog');
    return this.getRecipe(o);
  }

  async deleteRecipe(o: RecipeOwner, userId: number) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertOwner(o, tx);
      const before = await this.snapshot(o, tx);
      if (!before) throw new NotFoundException('Chưa có công thức');
      await tx.recipe.deleteMany({ where: ownerWhere(o) });
      await this.audit.log(userId, 'recipe', ownerKey(o), 'delete', before, null, tx);
    });
    this.events.emit('catalog');
    return { ok: true };
  }

  // ---------- Giá vốn món & đi chợ ----------

  /** Giá vốn một đơn vị món theo công thức tại `date` (null + danh sách thiếu nếu không tính được). */
  async productCost(productId: number, date = todayVN()) {
    await this.assertOwner({ kind: 'product', id: productId });
    const r = recipeUnitCost(await this.loadGraph(), productKey(productId), date);
    return { unitCost: r?.unitCost ?? null, missingCost: r?.missingCost ?? [], hasRecipe: !!r };
  }

  /** Giá vốn theo công thức của mọi món có công thức: `{ [productId]: unitCost | null }`. */
  async productCosts(date = todayVN()): Promise<Record<number, number | null>> {
    const g = await this.loadGraph();
    const out: Record<number, number | null> = {};
    for (const key of Object.keys(g.recipes)) {
      if (key.startsWith('product:')) out[Number(key.slice(8))] = recipeUnitCost(g, key, date)!.unitCost;
    }
    return out;
  }

  /** Bung nhu cầu món của ngày xuống nguyên liệu thô, kèm tiền theo giá tại ngày đó. */
  async shopping(date: string, demands: Demand[]): Promise<ShoppingView> {
    const g = await this.loadGraph();
    const e = expandDemand(g, demands);
    const missingCost: string[] = [];
    let total = 0;
    const raw = e.raw.map((l) => {
      const c = resolveIngredientCost(g.prices, l.ingredientId, date);
      if (c == null) missingCost.push(l.name);
      else total += c * l.qty;
      return { ...l, lineCost: c == null ? null : Math.round(c * l.qty) };
    });
    return { date, raw, semi: e.semi, noRecipe: e.noRecipe, totalCost: missingCost.length ? null : Math.round(total), missingCost };
  }
}
