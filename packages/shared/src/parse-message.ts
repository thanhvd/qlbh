import { fold, matches, normalizeLocation, splitRoomLocation } from './text';

export interface ParsedItem {
  qty: number;
  text: string;
  productId: number | null;
}

export interface ParsedMessage {
  name: string;
  room: string | null;
  location: string | null;
  items: ParsedItem[];
}

const LOC_RE = /^h{1,2}\d(\.?\d)?$/i;
const QTY_RE = /^\d{1,2}([.,]\d+)?$/;
const ROOM_RE = /^\d{3,5}[a-z]?$/i;

/** Tìm món khớp nhất: mọi từ đều có trong tên (không dấu), ưu tiên tên ngắn. */
export function matchProduct<T extends { id: number; name: string }>(products: T[], text: string): T | null {
  const hits = products.filter((p) => matches(p.name, text));
  if (hits.length) return hits.sort((a, b) => a.name.length - b.name.length)[0];
  const first = fold(text).split(/\s+/)[0];
  return products.find((p) => fold(p.name).split(/\s+/).some((w) => w.startsWith(first))) ?? null;
}

/**
 * "C Mi 707 H2 2 ngô nếp 1 cánh" → { name: "C Mi", room: "707", location: "H2", items: [2 ngô nếp, 1 cánh] }.
 * Chỉ là gợi ý; người nhập xác nhận lại trên form.
 */
export function parseOrderMessage(
  text: string,
  products: { id: number; name: string }[],
  locationCodes: string[] = [],
): ParsedMessage {
  const known = new Set(locationCodes.map((c) => normalizeLocation(c)));
  const tokens = text.split(/[\s,;+\n]+/).filter(Boolean);
  const out: ParsedMessage = { name: '', room: null, location: null, items: [] };
  const nameParts: string[] = [];
  let cur: ParsedItem | null = null;
  let seenAddress = false;

  for (const t of tokens) {
    const combo = splitRoomLocation(t);
    if (combo && !out.room) {
      out.room = combo.room;
      out.location = combo.location;
      seenAddress = true;
      continue;
    }
    if (LOC_RE.test(t) || known.has(normalizeLocation(t))) {
      out.location = normalizeLocation(t);
      seenAddress = true;
      continue;
    }
    if (ROOM_RE.test(t) && !out.room) {
      out.room = t.toUpperCase();
      seenAddress = true;
      continue;
    }
    if (QTY_RE.test(t)) {
      cur = { qty: Number(t.replace(',', '.')), text: '', productId: null };
      out.items.push(cur);
      continue;
    }
    if (cur) cur.text = `${cur.text} ${t}`.trim();
    else if (!seenAddress) nameParts.push(t);
  }

  out.name = nameParts.join(' ');
  out.items = out.items.filter((i) => i.text);
  for (const i of out.items) i.productId = matchProduct(products, i.text)?.id ?? null;
  return out;
}
