// Công thức lồng: giá vốn theo công thức và bung nhu cầu xuống nguyên liệu thô.
// Khoá tiền đều có chữ "cost" để API tự ẩn với người không phải admin.

export type IngredientKind = 'raw' | 'semi';

export interface IngredientInfo {
  id: number;
  name: string;
  unit: string;
  kind: IngredientKind;
}

export interface IngredientPriceRow {
  ingredientId: number;
  effectiveFrom: string; // YYYY-MM-DD
  unitCost: number;
}

export interface RecipeData {
  yieldQty: number;
  lines: { ingredientId: number; qty: number }[];
}

/** Dữ liệu đã nạp sẵn (nguyên liệu, giá, công thức chưa xoá). Khoá công thức: `product:<id>` hoặc `ingredient:<id>`. */
export interface RecipeGraph {
  ingredients: Record<number, IngredientInfo>;
  prices: IngredientPriceRow[];
  recipes: Record<string, RecipeData>;
}

export const productKey = (id: number) => `product:${id}`;
export const semiKey = (id: number) => `ingredient:${id}`;

/** Giá hiệu lực = mức có ngày áp dụng lớn nhất ≤ `date`; không có → null. */
export function resolveIngredientCost(prices: IngredientPriceRow[], ingredientId: number, date: string): number | null {
  let best: IngredientPriceRow | null = null;
  for (const p of prices) {
    if (p.ingredientId !== ingredientId || p.effectiveFrom.slice(0, 10) > date.slice(0, 10)) continue;
    if (!best || p.effectiveFrom > best.effectiveFrom) best = p;
  }
  return best?.unitCost ?? null;
}

interface Cost {
  cost: number | null; // chưa làm tròn
  missing: string[];
}

function addMissing(into: string[], names: string[]) {
  for (const n of names) if (!into.includes(n)) into.push(n);
}

/** Giá một đơn vị nguyên liệu tại `date`: thô theo bảng giá, bán thành phẩm theo công thức (đệ quy, có memo). */
function ingredientCost(g: RecipeGraph, id: number, date: string, memo: Map<number, Cost>, visiting: Set<number>): Cost {
  const hit = memo.get(id);
  if (hit) return hit;
  const ing = g.ingredients[id];
  let res: Cost;
  if (!ing) res = { cost: null, missing: [`#${id}`] };
  else if (ing.kind === 'raw') {
    const c = resolveIngredientCost(g.prices, id, date);
    res = { cost: c, missing: c == null ? [ing.name] : [] };
  } else if (visiting.has(id)) {
    // Dữ liệu vòng tròn lọt qua kiểm tra (vd sửa DB tay): coi như thiếu, không lặp vô hạn.
    return { cost: null, missing: [ing.name] };
  } else {
    visiting.add(id);
    const r = g.recipes[semiKey(id)];
    res = r ? sumRecipe(g, r, date, memo, visiting).total : { cost: null, missing: [ing.name] };
    visiting.delete(id);
  }
  memo.set(id, res);
  return res;
}

function sumRecipe(g: RecipeGraph, r: RecipeData, date: string, memo: Map<number, Cost>, visiting: Set<number>) {
  const missing: string[] = [];
  let sum = 0;
  const lines = r.lines.map((l) => {
    const c = ingredientCost(g, l.ingredientId, date, memo, visiting);
    addMissing(missing, c.missing);
    const lineCost = c.cost == null ? null : c.cost * l.qty;
    if (lineCost != null) sum += lineCost;
    return { ...l, unitCost: c.cost, lineCost };
  });
  const cost = missing.length || !(r.yieldQty > 0) ? null : sum / r.yieldQty;
  return { lines, total: { cost, missing } };
}

export interface RecipeCostResult {
  unitCost: number | null;
  missingCost: string[];
  lines: { ingredientId: number; qty: number; unitCost: number | null; lineCost: number | null }[];
}

/** Giá vốn một đơn vị của món / bán thành phẩm `key` tại `date`; null nếu chưa có công thức. Làm tròn đồng ở bước cuối. */
export function recipeUnitCost(g: RecipeGraph, key: string, date: string): RecipeCostResult | null {
  const r = g.recipes[key];
  if (!r) return null;
  const visiting = new Set<number>();
  if (key.startsWith('ingredient:')) visiting.add(Number(key.slice(11)));
  const { lines, total } = sumRecipe(g, r, date, new Map(), visiting);
  const round = (n: number | null) => (n == null ? null : Math.round(n));
  return {
    unitCost: round(total.cost),
    missingCost: total.missing,
    lines: lines.map((l) => ({ ...l, unitCost: round(l.unitCost), lineCost: round(l.lineCost) })),
  };
}

export interface DemandLine {
  ingredientId: number;
  name: string;
  unit: string;
  qty: number;
}

export interface Demand {
  key: string;
  name: string;
  unit: string;
  qty: number;
}

export interface ExpandResult {
  raw: DemandLine[];
  semi: DemandLine[];
  noRecipe: Demand[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'vi');

/** Bung nhu cầu (món hoặc bán thành phẩm, số lượng) xuống nguyên liệu thô, cộng dồn; giữ riêng bán thành phẩm cần làm và thứ chưa có công thức. */
export function expandDemand(g: RecipeGraph, demands: Demand[]): ExpandResult {
  const raw = new Map<number, number>();
  const semi = new Map<number, number>();
  const noRecipe = new Map<string, Demand>();
  const walk = (d: Demand, visiting: Set<string>) => {
    const r = g.recipes[d.key];
    if (!r || !(r.yieldQty > 0) || visiting.has(d.key)) {
      const prev = noRecipe.get(d.key);
      noRecipe.set(d.key, { ...d, qty: (prev?.qty ?? 0) + d.qty });
      return;
    }
    visiting.add(d.key);
    const batches = d.qty / r.yieldQty;
    for (const l of r.lines) {
      const ing = g.ingredients[l.ingredientId];
      if (!ing) continue;
      const need = l.qty * batches;
      if (ing.kind === 'raw') raw.set(ing.id, (raw.get(ing.id) ?? 0) + need);
      else {
        semi.set(ing.id, (semi.get(ing.id) ?? 0) + need);
        walk({ key: semiKey(ing.id), name: ing.name, unit: ing.unit, qty: need }, visiting);
      }
    }
    visiting.delete(d.key);
  };
  for (const d of demands) if (d.qty > 0) walk(d, new Set());
  const lines = (m: Map<number, number>) =>
    [...m].map(([id, qty]) => ({ ingredientId: id, name: g.ingredients[id].name, unit: g.ingredients[id].unit, qty: r3(qty) })).sort(byName);
  return {
    raw: lines(raw),
    semi: lines(semi),
    noRecipe: [...noRecipe.values()].map((d) => ({ ...d, qty: r3(d.qty) })).sort(byName),
  };
}

/** Nếu bán thành phẩm `semiId` dùng `lines` thì có vòng tròn không? Trả chuỗi tên "B → A → B" hoặc null. */
export function findCycle(g: RecipeGraph, semiId: number, lines: { ingredientId: number }[]): string[] | null {
  const next = (id: number) =>
    (id === semiId ? lines : (g.recipes[semiKey(id)]?.lines ?? []))
      .map((l) => l.ingredientId)
      .filter((x) => g.ingredients[x]?.kind === 'semi' || x === semiId);
  const seen = new Set<number>();
  const dfs = (id: number, path: number[]): number[] | null => {
    for (const n of next(id)) {
      if (n === semiId) return [...path, n];
      if (seen.has(n)) continue;
      seen.add(n);
      const found = dfs(n, [...path, n]);
      if (found) return found;
    }
    return null;
  };
  const path = dfs(semiId, [semiId]);
  return path && path.map((id) => g.ingredients[id]?.name ?? `#${id}`);
}
