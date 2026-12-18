// Kho theo lô: tồn không lưu, mô phỏng lại từng ngày từ phiếu kho + lượng ra (đơn, trừ khi nấu), phân bổ FEFO.
import { addDays } from './time';

/** Lô = phiếu `in`/`produce`. `key` là `product:<id>` hoặc `ingredient:<id>`. */
export interface StockLot {
  id: number;
  key: string;
  date: string; // YYYY-MM-DD, ngày vào kho
  mfgDate: string;
  expDate: string | null; // null = không hết hạn
  qty: number;
}

/** `discard` trừ (không xuống dưới 0); `count` gán số còn cuối ngày. "Huỷ cả lô" = count 0. */
export interface StockAdjust {
  lotId: number;
  date: string;
  kind: 'discard' | 'count';
  qty: number;
}

/** Lượng ra không gắn lô: bán (món theo ngày đơn) và trừ nguyên liệu khi nấu. */
export interface StockOut {
  key: string;
  date: string;
  qty: number;
}

export interface StockInput {
  lots: StockLot[];
  adjusts: StockAdjust[];
  outs: StockOut[];
}

export interface ItemStock {
  remaining: Map<number, number>; // lotId → số còn
  deficit: number; // phần thiếu chưa có lô bù (≥ 0)
}

export type LotStatus = 'expired' | 'expiring' | 'ok' | 'empty';

export const EXPIRING_DAYS = 2;
const EPS = 1e-9;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Thứ tự FEFO: HSD sớm nhất (trống cuối cùng), rồi NSX, rồi lô tạo trước. */
function fefo(a: StockLot, b: StockLot) {
  if (a.expDate !== b.expDate) {
    if (a.expDate == null) return 1;
    if (b.expDate == null) return -1;
    return a.expDate < b.expDate ? -1 : 1;
  }
  if (a.mfgDate !== b.mfgDate) return a.mfgDate < b.mfgDate ? -1 : 1;
  return a.id - b.id;
}

const usable = (l: StockLot, day: string) => l.mfgDate <= day && (l.expDate == null || l.expDate >= day);

/**
 * Trạng thái kho cuối ngày `until` của mọi mặt hàng có lô.
 * Trong một ngày: (1) lô vào kho, (2) phần thiếu mang sang + lượng ra trừ FEFO vào lô dùng được, (3) huỷ rồi kiểm kê.
 */
export function simulateStock(input: StockInput, until: string): Map<string, ItemStock> {
  const lotsByKey = new Map<string, StockLot[]>();
  const lotById = new Map<number, StockLot>();
  for (const l of input.lots) {
    if (l.date > until) continue;
    lotById.set(l.id, l);
    const arr = lotsByKey.get(l.key) ?? [];
    arr.push(l);
    lotsByKey.set(l.key, arr);
  }
  const outsByKey = new Map<string, Map<string, number>>();
  for (const o of input.outs) {
    if (o.date > until || !lotsByKey.has(o.key)) continue;
    const m = outsByKey.get(o.key) ?? new Map<string, number>();
    m.set(o.date, (m.get(o.date) ?? 0) + o.qty);
    outsByKey.set(o.key, m);
  }
  const adjByKey = new Map<string, StockAdjust[]>();
  for (const a of input.adjusts) {
    const lot = lotById.get(a.lotId);
    if (!lot || a.date > until) continue;
    const arr = adjByKey.get(lot.key) ?? [];
    arr.push(a);
    adjByKey.set(lot.key, arr);
  }

  const result = new Map<string, ItemStock>();
  for (const [key, lots] of lotsByKey) {
    const outs = outsByKey.get(key) ?? new Map<string, number>();
    const adjs = adjByKey.get(key) ?? [];
    const days = [...new Set([...lots.map((l) => l.date), ...outs.keys(), ...adjs.map((a) => a.date)])].sort();
    const remaining = new Map<number, number>();
    const present: StockLot[] = [];
    let deficit = 0;
    for (const day of days) {
      for (const l of lots) if (l.date === day) {
        remaining.set(l.id, l.qty);
        present.push(l);
      }
      let need = deficit + (outs.get(day) ?? 0);
      if (need > EPS) {
        for (const l of present.filter((x) => usable(x, day)).sort(fefo)) {
          const have = remaining.get(l.id)!;
          if (have <= EPS) continue;
          const take = Math.min(have, need);
          remaining.set(l.id, have - take);
          need -= take;
          if (need <= EPS) break;
        }
      }
      deficit = need > EPS ? need : 0;
      const today = adjs.filter((a) => a.date === day);
      for (const a of today) if (a.kind === 'discard') remaining.set(a.lotId, Math.max(0, remaining.get(a.lotId)! - a.qty));
      for (const a of today) if (a.kind === 'count') remaining.set(a.lotId, a.qty);
    }
    for (const [id, v] of remaining) remaining.set(id, r3(v));
    result.set(key, { remaining, deficit: r3(deficit) });
  }
  return result;
}

/**
 * Tồn dùng được cho ngày `date` (cột Tồn ở Soạn hàng): mọi phiếu và lượng ra trước `date`,
 * cộng lô vào kho trong `date`, chỉ lô còn hạn tới `date`, trừ phần thiếu. Mặt hàng không có lô → không có trong map.
 */
export function availableOn(input: StockInput, date: string): Map<string, number> {
  const before = (x: { date: string }) => x.date < date;
  const sim = simulateStock(
    { lots: input.lots.filter((l) => l.date <= date), adjusts: input.adjusts.filter(before), outs: input.outs.filter(before) },
    date,
  );
  const lotById = new Map(input.lots.map((l) => [l.id, l]));
  const out = new Map<string, number>();
  for (const [key, s] of sim) {
    let sum = 0;
    for (const [id, v] of s.remaining) if (usable(lotById.get(id)!, date)) sum += v;
    out.set(key, r3(sum - s.deficit));
  }
  return out;
}

/** Trạng thái hạn của lô khi xem ngày `date`. */
export function lotStatus(lot: { expDate: string | null }, remaining: number, date: string): LotStatus {
  if (remaining <= EPS) return 'empty';
  if (lot.expDate == null) return 'ok';
  if (lot.expDate < date) return 'expired';
  if (lot.expDate <= addDays(date, EXPIRING_DAYS)) return 'expiring';
  return 'ok';
}
