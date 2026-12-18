/** 14000 → "14.000đ". Tiền lưu bằng số nguyên đồng. */
export function formatVnd(n: number | null | undefined): string {
  return `${Math.round(n ?? 0).toLocaleString('vi-VN')}đ`;
}

export type PriceTier = 'retail' | 'wholesale';

export interface PriceRow {
  productId: number;
  tier: PriceTier;
  effectiveFrom: string; // YYYY-MM-DD
  price: number;
  profit: number;
}

/**
 * Giá hiệu lực = dòng có ngày áp dụng lớn nhất ≤ ngày đơn, đúng mức giá (tier).
 * Không có giá Sỉ → dùng giá Lẻ.
 */
export function resolvePrice(
  rows: PriceRow[],
  productId: number,
  date: string,
  tier: PriceTier = 'retail',
): PriceRow | null {
  const pick = (t: PriceTier) =>
    rows
      .filter((r) => r.productId === productId && r.tier === t && r.effectiveFrom.slice(0, 10) <= date.slice(0, 10))
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null;
  return pick(tier) ?? (tier === 'retail' ? null : pick('retail'));
}

/** Số lượng nhập theo đơn vị phụ → đơn vị chính (3 lạng × 0,1 = 0,3 kg), làm tròn 3 chữ số như cột `qty`. */
export function toMainQty(n: number, factor: number): number {
  return Math.round(n * factor * 1000) / 1000;
}

export interface LineInput {
  qty: number;
  unitPrice: number;
  unitProfit: number;
}

export function lineTotals(l: LineInput): { amount: number; profit: number } {
  return { amount: Math.round(l.qty * l.unitPrice), profit: Math.round(l.qty * l.unitProfit) };
}

/** Thành tiền đơn = Σ(SL × đơn giá) + điều chỉnh; lãi đơn = Σ(SL × lãi/ĐVT) + điều chỉnh (như SỔ ĐƠN). */
export function orderTotals(lines: LineInput[], adjustment = 0): { total: number; profit: number } {
  let total = adjustment;
  let profit = adjustment;
  for (const l of lines) {
    const t = lineTotals(l);
    total += t.amount;
    profit += t.profit;
  }
  return { total, profit };
}

/** Kiểm tra một mức giá. Trả về lỗi (chặn) và cảnh báo (cho qua). */
export function validatePrice(price: number, profit: number): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!(price > 0)) errors.push('Giá bán phải > 0');
  if (profit > price) errors.push('Lãi không được lớn hơn giá bán');
  if (price > 0 && profit <= price) {
    const pct = (profit / price) * 100;
    if (pct < 10) warnings.push(`% lãi thấp (${pct.toFixed(0)}%)`);
    if (pct > 80) warnings.push(`% lãi cao (${pct.toFixed(0)}%)`);
  }
  return { errors, warnings };
}

/**
 * Dòng so sánh với kỳ trước: `pct` → "▲ 25% so với kỳ trước" (phần trăm thay đổi, số nguyên);
 * `points` → "▲ 2,9 điểm % so với kỳ trước" (hiệu hai tỉ lệ %, 1 chữ số thập phân). Kỳ trước bằng 0 → "".
 */
export function compareToPrev(cur: number, prev: number, mode: 'pct' | 'points' = 'pct'): string {
  if (!prev) return '';
  const d = mode === 'points' ? cur - prev : ((cur - prev) / Math.abs(prev)) * 100;
  const x = mode === 'points' ? Math.abs(d).toFixed(1).replace('.', ',') : Math.abs(d).toFixed(0);
  return `${d >= 0 ? '▲' : '▼'} ${x}${mode === 'points' ? ' điểm %' : '%'} so với kỳ trước`;
}
