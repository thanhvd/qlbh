import { describe, expect, it } from 'vitest';
import { expandDemand, findCycle, productKey, recipeUnitCost, resolveIngredientCost, RecipeGraph, semiKey } from './index';

// Dữ liệu theo các scenario trong specs/recipes.
const CHAN_GA = 1, TAC = 2, DUONG = 3, SOT = 4, SUN_GA = 5, SA = 6, SOT_A = 7, SOT_B = 8;
const D = '2026-12-20';

function graph(): RecipeGraph {
  return {
    ingredients: {
      [CHAN_GA]: { id: CHAN_GA, name: 'Chân gà', unit: 'kg', kind: 'raw' },
      [TAC]: { id: TAC, name: 'Tắc', unit: 'kg', kind: 'raw' },
      [DUONG]: { id: DUONG, name: 'Đường', unit: 'kg', kind: 'raw' },
      [SOT]: { id: SOT, name: 'Nước sốt tắc', unit: 'lít', kind: 'semi' },
      [SUN_GA]: { id: SUN_GA, name: 'Sụn gà', unit: 'kg', kind: 'raw' },
      [SA]: { id: SA, name: 'Sả', unit: 'cây', kind: 'raw' },
      [SOT_A]: { id: SOT_A, name: 'Sốt A', unit: 'lít', kind: 'semi' },
      [SOT_B]: { id: SOT_B, name: 'Sốt B', unit: 'lít', kind: 'semi' },
    },
    prices: [
      { ingredientId: CHAN_GA, effectiveFrom: '2026-12-01', unitCost: 80000 },
      { ingredientId: CHAN_GA, effectiveFrom: '2026-12-25', unitCost: 90000 },
      { ingredientId: TAC, effectiveFrom: '2026-12-01', unitCost: 40000 },
      { ingredientId: DUONG, effectiveFrom: '2026-12-01', unitCost: 20000 },
      { ingredientId: SUN_GA, effectiveFrom: '2026-12-01', unitCost: 120000 },
    ],
    recipes: {
      [semiKey(SOT)]: { yieldQty: 2, lines: [{ ingredientId: TAC, qty: 0.5 }, { ingredientId: DUONG, qty: 0.3 }] },
      [productKey(1)]: { yieldQty: 8, lines: [{ ingredientId: CHAN_GA, qty: 2 }, { ingredientId: SOT, qty: 0.4 }] },
      [productKey(2)]: { yieldQty: 5, lines: [{ ingredientId: SUN_GA, qty: 1 }, { ingredientId: SOT, qty: 0.3 }] },
      [semiKey(SOT_A)]: { yieldQty: 1, lines: [{ ingredientId: SOT_B, qty: 0.1 }] },
    },
  };
}

describe('giá nguyên liệu hiệu lực', () => {
  it('lấy mức mới nhất không sau ngày tra', () => {
    const g = graph();
    expect(resolveIngredientCost(g.prices, CHAN_GA, '2026-12-24')).toBe(80000);
    expect(resolveIngredientCost(g.prices, CHAN_GA, '2026-12-25')).toBe(90000);
    expect(resolveIngredientCost(g.prices, CHAN_GA, '2026-11-30')).toBeNull();
  });
});

describe('giá vốn theo công thức', () => {
  it('món dùng nước sốt: 13.000đ/lít và 20.650đ/hộp', () => {
    const g = graph();
    expect(recipeUnitCost(g, semiKey(SOT), D)!.unitCost).toBe(13000);
    const r = recipeUnitCost(g, productKey(1), D)!;
    expect(r.unitCost).toBe(20650);
    expect(r.missingCost).toEqual([]);
    expect(r.lines.map((l) => l.lineCost)).toEqual([160000, 5200]);
  });

  it('chưa có công thức → null', () => {
    expect(recipeUnitCost(graph(), productKey(99), D)).toBeNull();
  });

  it('thiếu giá sả → không tính được, không coi là 0đ', () => {
    const g = graph();
    g.recipes[productKey(1)].lines.push({ ingredientId: SA, qty: 10 });
    const r = recipeUnitCost(g, productKey(1), D)!;
    expect(r.unitCost).toBeNull();
    expect(r.missingCost).toEqual(['Sả']);
  });

  it('thiếu sâu trong bán thành phẩm', () => {
    const g = graph();
    g.prices = g.prices.filter((p) => p.ingredientId !== DUONG);
    const r = recipeUnitCost(g, productKey(1), D)!;
    expect(r.unitCost).toBeNull();
    expect(r.missingCost).toEqual(['Đường']);
  });

  it('bán thành phẩm chưa có công thức → thiếu', () => {
    const g = graph();
    delete g.recipes[semiKey(SOT)];
    expect(recipeUnitCost(g, productKey(1), D)!.missingCost).toEqual(['Nước sốt tắc']);
  });

  it('dữ liệu vòng tròn có sẵn không làm treo', () => {
    const g = graph();
    g.recipes[semiKey(SOT_B)] = { yieldQty: 1, lines: [{ ingredientId: SOT_A, qty: 1 }] };
    expect(recipeUnitCost(g, semiKey(SOT_A), D)!.unitCost).toBeNull();
    const e = expandDemand(g, [{ key: semiKey(SOT_A), name: 'Sốt A', unit: 'lít', qty: 1 }]);
    expect(e.noRecipe.map((x) => x.name)).toEqual(['Sốt A']);
  });
});

describe('bung nhu cầu', () => {
  it('hai món dùng chung nước sốt: 1,1 lít sốt, 0,275 kg tắc', () => {
    const e = expandDemand(graph(), [
      { key: productKey(1), name: 'Chân gà sả tắc', unit: 'hộp', qty: 16 },
      { key: productKey(2), name: 'Sụn gà sốt tắc', unit: 'hộp', qty: 5 },
    ]);
    expect(e.semi).toEqual([{ ingredientId: SOT, name: 'Nước sốt tắc', unit: 'lít', qty: 1.1 }]);
    expect(Object.fromEntries(e.raw.map((x) => [x.name, x.qty]))).toEqual({ 'Chân gà': 4, 'Đường': 0.165, 'Sụn gà': 1, 'Tắc': 0.275 });
    expect(e.raw.map((x) => x.name)).toEqual(['Chân gà', 'Đường', 'Sụn gà', 'Tắc']);
    expect(e.noRecipe).toEqual([]);
  });

  it('món chưa có công thức nằm trong danh sách riêng', () => {
    const e = expandDemand(graph(), [{ key: productKey(9), name: 'Ngô nếp', unit: 'bắp', qty: 10 }]);
    expect(e.noRecipe).toEqual([{ key: productKey(9), name: 'Ngô nếp', unit: 'bắp', qty: 10 }]);
    expect(e.raw).toEqual([]);
  });
});

describe('chặn vòng tròn', () => {
  it('Sốt B dùng Sốt A trong khi Sốt A dùng Sốt B', () => {
    expect(findCycle(graph(), SOT_B, [{ ingredientId: SOT_A }])).toEqual(['Sốt B', 'Sốt A', 'Sốt B']);
  });

  it('không vòng tròn → null', () => {
    expect(findCycle(graph(), SOT_B, [{ ingredientId: TAC }, { ingredientId: SOT }])).toBeNull();
  });
});
