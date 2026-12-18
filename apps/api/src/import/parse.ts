// Logic thuần (không DB) để đọc CSV xuất từ Google Sheet: BẢNG GIÁ, SỔ ĐƠN, THU NỢ.
import { fold, formatOrderCode, normalizeLocation, parseOrderCode, parseSlot, splitRoomLocation, todayVN } from '@qlbh/shared';

export type DateFormat = 'dmy' | 'mdy';
export type SheetFile = 'prices' | 'orders' | 'debts';
export type Tier = 'retail' | 'wholesale';

export interface ImportWarning {
  file: SheetFile;
  row: number; // số dòng trên sheet (1 = dòng đầu)
  message: string;
}

export const DEFAULT_START = '2026-10-21';

// ---------- CSV / ô ----------

/** CSV theo RFC4180: dấu ngoặc kép, "" trong ngoặc, dấu phẩy/xuống dòng trong ngoặc, BOM. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const DMY_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/;
const ISO_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/;

function isoOf(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Sheet để locale US: có phần đầu > 12 → d/m; có phần hai > 12 → m/d; không rõ → m/d. */
export function detectDateFormat(values: string[]): DateFormat {
  const parts = values.map((v) => v.trim().match(DMY_RE)).filter((m): m is RegExpMatchArray => !!m);
  if (parts.some((m) => Number(m[1]) > 12)) return 'dmy';
  return 'mdy';
}

/** ISO, d/m/yyyy hoặc m/d/yyyy (kèm giờ phía sau cũng được) → YYYY-MM-DD. */
export function parseDate(v: string, fmt: DateFormat): string | null {
  const s = v.trim();
  let m = s.match(ISO_RE);
  if (m) return isoOf(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(DMY_RE);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  return fmt === 'dmy' ? isoOf(y, b, a) : isoOf(y, a, b);
}

/**
 * "14.000đ", "14,000", "₫14,000.00" → 14000; "1.5" → 1.5 (đơn vị nghìn, nhân hệ số sau).
 * Dấu . hoặc , cuối cùng theo sau bởi 1–2 chữ số là phần thập phân; còn lại là phân cách nghìn.
 */
export function parseMoney(v: string): number | null {
  const s = v.replace(/[^\d.,-]/g, '');
  if (!/\d/.test(s)) return null;
  const neg = s.startsWith('-') || v.trim().startsWith('-');
  const dec = s.match(/[.,](\d{1,2})$/);
  const intPart = (dec ? s.slice(0, dec.index) : s).replace(/\D/g, '');
  const n = Number(intPart || '0') + (dec ? Number(`0.${dec[1]}`) : 0);
  return neg ? -n : n;
}

/** Số lượng có thể lẻ: "1,5" | "0.5". */
export function parseQty(v: string): number | null {
  const s = v.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const TRUE_WORDS = new Set(['true', 'x', '✓', '✔', '1', 'co', 'yes']);
export const parseBool = (v: string) => TRUE_WORDS.has(fold(v));

/** Giá trung vị < 1000 → sheet ghi theo nghìn đồng → nhân 1000. */
export function detectMultiplier(values: (number | null)[]): number {
  const xs = values.filter((x): x is number => x != null && x > 0).sort((a, b) => a - b);
  if (!xs.length) return 1;
  return xs[Math.floor(xs.length / 2)] < 1000 ? 1000 : 1;
}

// Bỏ phần đơn vị trong ngoặc: "Giá bán (đ)" → "giaban".
const headerKey = (s: string) => fold(s.replace(/\([^)]*\)/g, '')).replace(/[^a-z0-9]/g, '');

/** Tìm dòng tiêu đề (trong 10 dòng đầu) rồi vị trí từng cột theo tên. Chỉ khi KHÔNG có dòng tiêu đề mới dùng vị trí mặc định
 *  (có tiêu đề mà thiếu cột thì để trống, tránh đọc nhầm cột khác). */
function locateColumns<K extends string>(rows: string[][], names: Record<K, string[]>, positions: Partial<Record<K, number>> = {}) {
  const keys = Object.keys(names) as K[];
  const wanted = new Map<string, K>();
  for (const k of keys) for (const n of names[k]) wanted.set(headerKey(n), k);
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 10) && headerRow < 0; i++) {
    if (rows[i].filter((c) => wanted.has(headerKey(c))).length >= 2) headerRow = i;
  }
  const col = {} as Record<K, number>;
  for (const k of keys) col[k] = headerRow >= 0 ? -1 : (positions[k] ?? -1);
  if (headerRow >= 0) {
    const found = new Set<K>();
    rows[headerRow].forEach((c, i) => {
      const k = wanted.get(headerKey(c));
      if (k && !found.has(k)) {
        found.add(k);
        col[k] = i;
      }
    });
  }
  return { start: headerRow + 1, col, hasHeader: headerRow >= 0 };
}

const cellOf = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
// Dòng chỉ còn ô tick FALSE (checkbox trống) cũng là dòng trống.
const isEmptyRow = (r: string[]) => r.every((c) => !c.trim() || /^false$/i.test(c.trim()));
export const cleanName = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const round = (n: number) => Math.round(n);

// ---------- Món ----------

// Chỉ nhận dấu "/" để không nhầm "0.5kg", "Combo 2-3" thành ngày.
const NAME_DATE_RE = /[\s([-]*(?:ngày|ngay)?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?!\d)[\s)\]]*/i;

/**
 * "Ngô ngọt ngày 20/11" → { baseName "Ngô ngọt", effectiveFrom 2026-11-20 }; "Cánh gà Sope" → giá sỉ của "Cánh gà".
 * Năm thiếu lấy `year`; nếu ra ngày sau hôm nay thì lùi một năm.
 */
export function parseProductName(name: string, year: number, today = todayVN()): { baseName: string; tier: Tier; effectiveFrom: string | null } {
  let base = cleanName(name);
  let effectiveFrom: string | null = null;
  const m = base.match(NAME_DATE_RE);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = m[3] ? (Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3])) : year;
    let iso = isoOf(y, mo, d);
    if (iso && !m[3] && iso > today) iso = isoOf(y - 1, mo, d);
    if (iso) {
      effectiveFrom = iso;
      base = `${base.slice(0, m.index)} ${base.slice(m.index! + m[0].length)}`;
    }
  }
  let tier: Tier = 'retail';
  if (/\bsope\b/i.test(base)) {
    tier = 'wholesale';
    base = base.replace(/\bsope\b/gi, ' ');
  }
  base = base.replace(/\s+/g, ' ').replace(/^[\s\-–(]+|[\s\-–(]+$/g, '').trim();
  return { baseName: base || cleanName(name), tier, effectiveFrom };
}

export interface PriceRow {
  row: number;
  name: string;
  price: number | null;
  profit: number | null;
  unit: string;
  group: string;
  effectiveFrom: string | null;
  inactive: boolean;
}

export interface ProductMapRow {
  sourceName: string;
  baseName: string;
  tier: Tier;
  effectiveFrom: string;
  price: number | null;
  profit: number | null;
  source: 'prices' | 'orders';
  unit: string;
  group: string;
  inactive?: boolean;
}

// ---------- Khách / đơn ----------

/** Tòa chuẩn hoá; "2404h2" ở cột phòng (hoặc tòa) được tách thành phòng 2404, tòa H2. */
export function normalizeAddress(toa: string, phong: string): { locationCode: string | null; room: string | null } {
  const sp = splitRoomLocation(phong) ?? (phong.trim() ? null : splitRoomLocation(toa));
  if (sp) return { locationCode: sp.location, room: sp.room };
  return { locationCode: toa.trim() ? normalizeLocation(toa) : null, room: phong.trim().toUpperCase() || null };
}

const nameKey = (name: string) => fold(cleanName(name));

/** Khoá nhập đơn: ngày|ca|khách|tòa|phòng — trùng khoá thì là cùng một đơn. */
export function orderKey(date: string, ca: string, name: string, locationCode: string | null, room: string | null): string {
  const slot = parseSlot(ca);
  return [date, slot ?? ca.trim().toLowerCase(), nameKey(name), locationCode ?? '', room ?? ''].join('|');
}

/** Khoá THU NỢ (không có ca): ngày|khách|tòa|phòng. */
export const debtKey = (date: string, name: string, locationCode: string | null, room: string | null) =>
  [date, nameKey(name), locationCode ?? '', room ?? ''].join('|');

export const customerKey = (name: string, locationCode: string | null, room: string | null) =>
  [nameKey(name), locationCode ?? '', room ?? ''].join('|');

export interface ImportLine {
  row: number;
  productName: string;
  qty: number;
  unitPrice: number;
  unitProfit: number;
  amount: number;
  profit: number;
}

export interface ImportOrder {
  key: string;
  date: string;
  slotMinutes: number | null;
  name: string;
  locationCode: string | null;
  room: string | null;
  items: ImportLine[];
  adjustment: number;
  /** Tổng thô cột Thành tiền / Lãi của sheet (đã gồm điều chỉnh) — dùng để đối chiếu. */
  sheetRevenue: number;
  sheetProfit: number;
  notes: string[];
  delivered: boolean;
  paid: boolean;
  cancelled: boolean;
  /** Mã đơn cột "Mã đơn" (chuẩn hoá chữ hoa); null = trống/sai dạng → cấp mã mới khi nhập. */
  code: string | null;
  rows: number[];
}

export interface DebtRow {
  row: number;
  key: string;
  reminderCount: number;
  remindedAt: string | null;
  paid: boolean;
  paidAt: string | null;
  note: string | null;
}

export interface MergeGroup {
  locationCode: string | null;
  room: string | null;
  keep: string;
  merge: string[];
  names: { name: string; orders: number }[];
}

export interface CustomerMergeDecision {
  keep: string;
  merge: string[];
  locationCode?: string | null;
  room?: string | null;
}

const ORDER_COLS = {
  date: ['Ngày'],
  ca: ['Ca'],
  name: ['Khách', 'Khách hàng', 'Tên khách'],
  toa: ['Tòa', 'Toà'],
  phong: ['Phòng'],
  product: ['Món', 'Tên món'],
  qty: ['SL', 'Số lượng'],
  unitPrice: ['Đơn giá'],
  amount: ['Thành tiền'],
  unitProfit: ['Lãi/ĐVT', 'Lãi ĐVT'],
  profit: ['Lãi'],
  adjustment: ['± Điều chỉnh', 'Điều chỉnh'],
  note: ['Ghi chú', 'Giờ giao / Ghi chú'],
  shipper: ['Người ship'],
  delivered: ['Đã giao'],
  paid: ['Đã thu tiền', 'Đã thu'],
  cancelled: ['Huỷ', 'Hủy'],
  code: ['Mã đơn'],
};
// Cột A..R của SỔ ĐƠN thật khi không đọc được tiêu đề (H = ĐVT, Q = Thu nợ chỉ đọc; cột Huỷ chỉ nhận theo tên).
const ORDER_POS = { date: 0, ca: 1, name: 2, toa: 3, phong: 4, product: 5, qty: 6, unitPrice: 8, unitProfit: 9, adjustment: 10, amount: 11, profit: 12, note: 13, delivered: 14, paid: 15, code: 17 };

const PRICE_COLS = {
  name: ['Món', 'Tên món'],
  price: ['Giá bán', 'Giá'],
  profit: ['Lãi', 'Lãi/ĐVT'],
  cost: ['Giá vốn'],
  unit: ['ĐVT'],
  group: ['Nhóm'],
  effectiveFrom: ['Áp dụng từ ngày', 'Áp dụng từ'],
  inactive: ['Ngừng bán'],
};

const DEBT_COLS = {
  date: ['Ngày'],
  name: ['Khách', 'Khách hàng'],
  toa: ['Tòa', 'Toà'],
  phong: ['Phòng'],
  count: ['Số lần nhắc'],
  remindedAt: ['Ngày nhắc', 'Ngày nhắc gần nhất'],
  paid: ['Đã thu', 'Đã thu tiền'],
  paidAt: ['Ngày thu'],
  note: ['Ghi chú'],
};
// Sheet THU NỢ thật: A Khóa, B Ngày, C Khách hàng, D Tòa, E Phòng, F Món, G Số tiền, H Trạng thái, I Số ngày nợ, J Số lần nhắc, K Ngày nhắc gần nhất, L Đã thu tiền, M Ngày thu, N Ghi chú.
const DEBT_POS = { date: 1, name: 2, toa: 3, phong: 4, count: 9, remindedAt: 10, paid: 11, paidAt: 12, note: 13 };

export interface AnalyzeInput {
  prices?: string;
  orders?: string;
  debts?: string;
  dateFormat?: DateFormat;
  moneyMultiplier?: number;
  today?: string;
}

export interface Analysis {
  dateFormat: { prices: DateFormat | null; orders: DateFormat | null; debts: DateFormat | null };
  moneyMultiplier: { prices: number | null; orders: number | null };
  priceRows: PriceRow[];
  orders: ImportOrder[];
  products: ProductMapRow[];
  merges: MergeGroup[];
  debts: DebtRow[];
  /** Khoá đơn → dòng THU NỢ khớp (một dòng nợ khớp mọi ca của khách trong ngày). */
  debtByOrder: Map<string, DebtRow>;
  warnings: ImportWarning[];
  ledgerRows: number;
  firstDate: string | null;
}

function parsePrices(text: string, fmtOverride: DateFormat | undefined, override: number | undefined, warnings: ImportWarning[]) {
  const rows = parseCsv(text);
  const { start, col, hasHeader } = locateColumns(rows, PRICE_COLS);
  if (!hasHeader || col.name < 0 || col.price < 0) {
    warnings.push({ file: 'prices', row: 1, message: 'Không thấy cột "Món" và "Giá bán" trong BẢNG GIÁ' });
    return { rows: [] as PriceRow[], multiplier: null, fmt: null };
  }
  // Kiểu ngày đoán theo cả cột (một ô "01/10" đứng riêng thì không phân biệt được dd/mm hay mm/dd).
  const dateFmt = fmtOverride ?? detectDateFormat(rows.slice(start).map((r) => cellOf(r, col.effectiveFrom)).filter(Boolean));
  const raw = rows.slice(start).map((r, i) => ({
    row: start + i + 1,
    r,
    price: parseMoney(cellOf(r, col.price)),
    profit: parseMoney(cellOf(r, col.profit)),
    cost: parseMoney(cellOf(r, col.cost)),
  }));
  const k = override ?? detectMultiplier(raw.map((x) => x.price));
  const out: PriceRow[] = [];
  for (const x of raw) {
    const name = cleanName(cellOf(x.r, col.name));
    if (!name) {
      if (!isEmptyRow(x.r)) warnings.push({ file: 'prices', row: x.row, message: 'Thiếu tên món' });
      continue;
    }
    const price = x.price == null ? null : round(x.price * k);
    if (price == null) warnings.push({ file: 'prices', row: x.row, message: `"${name}" không đọc được giá` });
    const profit = x.profit != null ? round(x.profit * k) : x.cost != null && price != null ? price - round(x.cost * k) : null;
    const eff = cellOf(x.r, col.effectiveFrom);
    out.push({
      row: x.row,
      name,
      price,
      profit,
      unit: cellOf(x.r, col.unit),
      group: cellOf(x.r, col.group),
      effectiveFrom: eff ? parseDate(eff, dateFmt) : null,
      inactive: parseBool(cellOf(x.r, col.inactive)),
    });
  }
  return { rows: out, multiplier: k, fmt: dateFmt };
}

function parseLedger(text: string, fmtOverride: DateFormat | undefined, kOverride: number | undefined, warnings: ImportWarning[]) {
  const rows = parseCsv(text);
  const { start, col } = locateColumns(rows, ORDER_COLS, ORDER_POS);
  const body = rows.slice(start).map((r, i) => ({ row: start + i + 1, r }));
  const fmt = fmtOverride ?? detectDateFormat(body.map((x) => cellOf(x.r, col.date)));
  const k = kOverride ?? detectMultiplier(body.map((x) => parseMoney(cellOf(x.r, col.unitPrice))));
  const money = (r: string[], i: number) => {
    const v = parseMoney(cellOf(r, i));
    return v == null ? null : v * k;
  };
  const orders = new Map<string, ImportOrder>();
  let prev = null as { date: string; ca: string; name: string; toa: string; phong: string } | null;
  let count = 0;
  const withCode = new Set<string>(); // khoá đơn có ít nhất một dòng ghi mã
  for (const { row, r } of body) {
    if (isEmptyRow(r)) continue;
    const product = cleanName(cellOf(r, col.product));
    const adjustment = money(r, col.adjustment);
    if (!product && !adjustment) {
      warnings.push({ file: 'orders', row, message: 'Dòng không có món và không có điều chỉnh — bỏ qua' });
      continue;
    }
    // Ô trống kế thừa dòng trên: thiếu ngày → ngày dòng trên; thiếu cả khách/tòa/phòng → cùng đơn dòng trên.
    const rawDate = cellOf(r, col.date);
    const date: string | null = rawDate ? parseDate(rawDate, fmt) : (prev?.date ?? null);
    if (!date) {
      warnings.push({ file: 'orders', row, message: `Không đọc được ngày "${rawDate}"` });
      continue;
    }
    let ca = cellOf(r, col.ca);
    let name = cleanName(cellOf(r, col.name));
    let toa = cellOf(r, col.toa);
    let phong = cellOf(r, col.phong);
    if (!name && !toa && !phong && prev && prev.date === date) ({ ca, name, toa, phong } = { ...prev, ca: ca || prev.ca });
    if (!name) {
      warnings.push({ file: 'orders', row, message: 'Thiếu tên khách' });
      continue;
    }
    prev = { date, ca, name, toa, phong };
    const qty = parseQty(cellOf(r, col.qty));
    if (product && !adjustment && (qty == null || qty <= 0)) {
      // Không có gì để nhập: bỏ cả dòng, không tạo đơn rỗng 0đ.
      warnings.push({ file: 'orders', row, message: `"${product}": số lượng "${cellOf(r, col.qty)}" không hợp lệ — bỏ qua dòng` });
      continue;
    }
    count++;
    const addr = normalizeAddress(toa, phong);
    const key = orderKey(date, ca, name, addr.locationCode, addr.room);
    let o = orders.get(key);
    if (!o) {
      o = {
        key,
        date,
        slotMinutes: parseSlot(ca),
        name,
        ...addr,
        items: [],
        adjustment: 0,
        sheetRevenue: 0,
        sheetProfit: 0,
        notes: [],
        delivered: false,
        paid: false,
        cancelled: false,
        code: null,
        rows: [],
      };
      if (ca && o.slotMinutes == null) warnings.push({ file: 'orders', row, message: `Không đọc được ca "${ca}"` });
      orders.set(key, o);
    }
    o.rows.push(row);
    const rowAdj = round(adjustment ?? 0);
    o.adjustment += rowAdj;
    const note = cellOf(r, col.note);
    if (note && !o.notes.includes(note)) o.notes.push(note);
    o.delivered ||= parseBool(cellOf(r, col.delivered));
    o.paid ||= parseBool(cellOf(r, col.paid));
    o.cancelled ||= parseBool(cellOf(r, col.cancelled));
    // Mọi dòng (món) của một đơn ghi cùng một mã; lấy mã hợp lệ đầu tiên.
    const rawCode = cellOf(r, col.code);
    if (rawCode) {
      withCode.add(key);
      const pc = parseOrderCode(rawCode);
      if (!pc) warnings.push({ file: 'orders', row, message: `Mã đơn "${rawCode}" không hợp lệ — cấp mã mới` });
      else {
        const code = formatOrderCode(pc.date, pc.n);
        if (!o.code) o.code = code;
        else if (o.code !== code) warnings.push({ file: 'orders', row, message: `Mã đơn "${rawCode}" khác mã của đơn (${o.code}) — dùng ${o.code}` });
      }
    }
    const amountIn = money(r, col.amount);
    const profitIn = money(r, col.profit);
    if (!product) {
      // Dòng chỉ có điều chỉnh.
      o.sheetRevenue += round(amountIn ?? rowAdj);
      o.sheetProfit += round(profitIn ?? rowAdj);
      continue;
    }
    if (qty == null || qty <= 0) {
      // Bỏ dòng món nhưng vẫn giữ điều chỉnh của dòng (sheet vẫn cộng vào Thành tiền).
      warnings.push({ file: 'orders', row, message: `"${product}": số lượng "${cellOf(r, col.qty)}" không hợp lệ — bỏ dòng món, giữ điều chỉnh ${rowAdj}đ` });
      o.sheetRevenue += round(amountIn ?? rowAdj);
      o.sheetProfit += round(profitIn ?? rowAdj);
      continue;
    }
    const unitPrice = round(money(r, col.unitPrice) ?? (amountIn != null ? amountIn / qty : 0));
    const unitProfit = round(money(r, col.unitProfit) ?? (profitIn != null ? profitIn / qty : 0));
    o.items.push({
      row,
      productName: product,
      qty,
      unitPrice,
      unitProfit,
      // SỔ ĐƠN: Thành tiền = SL × Đơn giá + điều chỉnh (cùng dòng) → tách điều chỉnh ra để không cộng 2 lần.
      amount: amountIn != null ? round(amountIn) - rowAdj : round(qty * unitPrice),
      profit: profitIn != null ? round(profitIn) - rowAdj : round(qty * unitProfit),
    });
    o.sheetRevenue += amountIn != null ? round(amountIn) : round(qty * unitPrice) + rowAdj;
    o.sheetProfit += profitIn != null ? round(profitIn) : round(qty * unitProfit) + rowAdj;
  }
  // Sheet có cột "Mã đơn" mà đơn để trống → báo (sheet cũ không có cột thì im lặng).
  if (col.code >= 0) {
    for (const o of orders.values()) {
      if (!o.code && !withCode.has(o.key)) {
        warnings.push({ file: 'orders', row: o.rows[0], message: 'Thiếu mã đơn — cấp mã mới nếu đơn chưa có mã' });
      }
    }
  }
  return { orders: [...orders.values()], fmt, multiplier: k, count };
}

function parseDebts(text: string, fmtOverride: DateFormat | undefined, warnings: ImportWarning[]) {
  const rows = parseCsv(text);
  const { start, col } = locateColumns(rows, DEBT_COLS, DEBT_POS);
  const body = rows.slice(start).map((r, i) => ({ row: start + i + 1, r }));
  const fmt =
    fmtOverride ?? detectDateFormat(body.flatMap((x) => [cellOf(x.r, col.date), cellOf(x.r, col.remindedAt), cellOf(x.r, col.paidAt)]));
  const out: DebtRow[] = [];
  for (const { row, r } of body) {
    if (isEmptyRow(r)) continue;
    const date = parseDate(cellOf(r, col.date), fmt);
    const name = cleanName(cellOf(r, col.name));
    if (!date || !name) {
      warnings.push({ file: 'debts', row, message: !date ? `Không đọc được ngày "${cellOf(r, col.date)}"` : 'Thiếu tên khách' });
      continue;
    }
    const addr = normalizeAddress(cellOf(r, col.toa), cellOf(r, col.phong));
    const remindedAt = parseDate(cellOf(r, col.remindedAt), fmt);
    out.push({
      row,
      key: debtKey(date, name, addr.locationCode, addr.room),
      // Có ngày nhắc mà trống số lần → coi là đã nhắc 1 lần.
      reminderCount: Math.max(remindedAt ? 1 : 0, Math.round(parseQty(cellOf(r, col.count)) ?? 0)),
      remindedAt,
      paid: parseBool(cellOf(r, col.paid)),
      paidAt: parseDate(cellOf(r, col.paidAt), fmt),
      note: cellOf(r, col.note) || null,
    });
  }
  return { rows: out, fmt };
}

/** Đề xuất ánh xạ tên món trên sheet → món gốc + bậc giá + ngày áp dụng. BẢNG GIÁ trước, món chỉ có trong SỔ ĐƠN sau. */
export function proposeProducts(priceRows: PriceRow[], orders: ImportOrder[], firstDate: string | null, year: number, today?: string): ProductMapRow[] {
  const out = new Map<string, ProductMapRow>();
  const add = (sourceName: string, r: Omit<ProductMapRow, 'sourceName' | 'baseName' | 'tier' | 'effectiveFrom'>, sheetFrom: string | null = null) => {
    const p = parseProductName(sourceName, year, today);
    // Ngày trong tên món > cột "Áp dụng từ ngày" của BẢNG GIÁ > ngày đơn đầu tiên.
    const effectiveFrom = p.effectiveFrom ?? sheetFrom ?? firstDate ?? DEFAULT_START;
    // Cùng tên nhưng khác ngày áp dụng (VD "Cánh gà nướng" 25.000đ từ 01/10 và 22.500đ từ 19/11) là 2 mức giá.
    // Dòng từ SỔ ĐƠN chỉ bổ sung khi BẢNG GIÁ chưa có tên đó.
    const key = r.source === 'prices' ? `${fold(sourceName)}|${effectiveFrom}` : fold(sourceName);
    if (out.has(key) || (r.source === 'orders' && [...out.values()].some((x) => fold(x.sourceName) === key))) return;
    out.set(key, { sourceName, baseName: p.baseName, tier: p.tier, effectiveFrom, ...r });
  };
  for (const r of priceRows) add(r.name, { price: r.price, profit: r.profit, source: 'prices', unit: r.unit, group: r.group, inactive: r.inactive }, r.effectiveFrom);
  const lines = orders.flatMap((o) => o.items.map((i) => ({ ...i, date: o.date }))).sort((a, b) => a.date.localeCompare(b.date));
  for (const l of lines) add(l.productName, { price: l.unitPrice || null, profit: l.unitPrice ? l.unitProfit : null, source: 'orders', unit: '', group: '' });
  return [...out.values()];
}

/** Gợi ý gộp khách: cùng tòa + phòng mà khác tên → giữ tên nhiều đơn nhất. */
export function proposeMerges(orders: ImportOrder[]): MergeGroup[] {
  const byAddr = new Map<string, { locationCode: string | null; room: string | null; names: Map<string, { name: string; orders: number }> }>();
  for (const o of orders) {
    if (!o.room) continue;
    const a = `${o.locationCode ?? ''}|${o.room}`;
    let g = byAddr.get(a);
    if (!g) byAddr.set(a, (g = { locationCode: o.locationCode, room: o.room, names: new Map() }));
    const n = g.names.get(nameKey(o.name)) ?? { name: o.name, orders: 0 };
    n.orders++;
    g.names.set(nameKey(o.name), n);
  }
  const groups: MergeGroup[] = [];
  for (const g of byAddr.values()) {
    if (g.names.size < 2) continue;
    const names = [...g.names.values()].sort((a, b) => b.orders - a.orders);
    groups.push({ locationCode: g.locationCode, room: g.room, keep: names[0].name, merge: names.slice(1).map((n) => n.name), names });
  }
  return groups;
}

/** Tên khách sau khi áp các nhóm gộp đã duyệt (nhóm không ghi tòa/phòng thì áp mọi địa chỉ). */
export function canonicalName(name: string, locationCode: string | null, room: string | null, merges: CustomerMergeDecision[]): string {
  const k = nameKey(name);
  const m = merges.find(
    (g) =>
      g.merge.some((x) => nameKey(x) === k) &&
      (g.locationCode === undefined || ((g.locationCode ?? null) === locationCode && (g.room ?? null) === room)),
  );
  return m ? cleanName(m.keep) : name;
}

export function analyze(input: AnalyzeInput): Analysis {
  const warnings: ImportWarning[] = [];
  const prices = input.prices ? parsePrices(input.prices, input.dateFormat, input.moneyMultiplier, warnings) : null;
  const ledger = input.orders ? parseLedger(input.orders, input.dateFormat, input.moneyMultiplier, warnings) : null;
  const debts = input.debts ? parseDebts(input.debts, input.dateFormat, warnings) : null;
  const orders = ledger?.orders ?? [];
  const dates = orders.map((o) => o.date).sort();
  const firstDate = dates[0] ?? null;
  const year = dates.length ? Number(dates[dates.length - 1].slice(0, 4)) : 2026;
  const byDebtKey = new Map<string, ImportOrder[]>();
  for (const o of orders) {
    const k = debtKey(o.date, o.name, o.locationCode, o.room);
    byDebtKey.set(k, [...(byDebtKey.get(k) ?? []), o]);
  }
  const debtByOrder = new Map<string, DebtRow>();
  for (const d of debts?.rows ?? []) {
    const matched = byDebtKey.get(d.key);
    if (!matched) warnings.push({ file: 'debts', row: d.row, message: `Không khớp đơn nào trong SỔ ĐƠN (${d.key})` });
    for (const o of matched ?? []) debtByOrder.set(o.key, d);
  }
  return {
    dateFormat: { prices: prices?.fmt ?? null, orders: ledger?.fmt ?? null, debts: debts?.fmt ?? null },
    moneyMultiplier: { prices: prices?.multiplier ?? null, orders: ledger?.multiplier ?? null },
    priceRows: prices?.rows ?? [],
    orders,
    products: proposeProducts(prices?.rows ?? [], orders, firstDate, year, input.today),
    merges: proposeMerges(orders),
    debts: debts?.rows ?? [],
    debtByOrder,
    warnings,
    ledgerRows: ledger?.count ?? 0,
    firstDate,
  };
}

/** Doanh thu/lãi theo ngày tính từ sheet (bỏ đơn huỷ). */
export function sheetDayTotals(orders: ImportOrder[]) {
  const days = new Map<string, { revenue: number; profit: number }>();
  for (const o of orders) {
    if (o.cancelled) continue;
    const d = days.get(o.date) ?? { revenue: 0, profit: 0 };
    d.revenue += o.sheetRevenue;
    d.profit += o.sheetProfit;
    days.set(o.date, d);
  }
  return days;
}
