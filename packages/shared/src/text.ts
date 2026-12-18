/** Bỏ dấu tiếng Việt, giữ hoa/thường: "Hoài Đức" → "Hoai Duc". */
export function unaccent(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** Bỏ dấu tiếng Việt + lowercase để tìm kiếm: "Ngô nếp" → "ngo nep". */
export function fold(s: string): string {
  return unaccent(s).toLowerCase().trim();
}

/** Mọi từ trong query (không dấu) đều xuất hiện trong text. */
export function matches(text: string, query: string): boolean {
  const t = fold(text);
  return fold(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}

/** Văn bản để tìm khách: tên, tên khác, mọi địa chỉ (mặc định + phụ), SĐT. */
export function customerSearchText(c: {
  name: string;
  aliases: string[];
  locationCode: string | null;
  room: string | null;
  phone: string | null;
  addresses?: { locationCode: string; room: string | null }[];
}): string {
  return [c.name, ...c.aliases, c.locationCode, c.room, ...(c.addresses ?? []).flatMap((a) => [a.locationCode, a.room]), c.phone].join(' ');
}

/**
 * Chuẩn hoá mã tòa: "H3.1" → "H31", "HH4" → "H4", "h 2" → "H2", "cty k" → "CTY K".
 * Mã không phải dạng Hxx chỉ được viết hoa + gộp khoảng trắng.
 */
export function normalizeLocation(raw: string): string {
  const s = fold(raw).toUpperCase().replace(/\s+/g, ' ').trim();
  const m = s.match(/^H+\s*(\d)\s*\.?\s*(\d)?$/);
  if (m) return `H${m[1]}${m[2] ?? ''}`;
  return s;
}

/** Tách "2404h2" / "h2 2404" / "2404 H3.1" → { room, location }. Không nhận ra → null. */
export function splitRoomLocation(raw: string): { room: string; location: string } | null {
  const s = raw.trim();
  const loc = '(h{1,2}\\s*\\d(?:\\s*\\.?\\s*\\d)?)';
  const room = '([0-9]{2,5}[a-z]?)';
  let m = s.match(new RegExp(`^${room}\\s*[-/ ]?\\s*${loc}$`, 'i'));
  if (m) return { room: m[1].toUpperCase(), location: normalizeLocation(m[2]) };
  m = s.match(new RegExp(`^${loc}\\s*[-/ ]?\\s*${room}$`, 'i'));
  if (m) return { room: m[2].toUpperCase(), location: normalizeLocation(m[1]) };
  return null;
}

/** So sánh số phòng tự nhiên: "707" < "1204" < "1204A". */
export function compareRoom(a?: string | null, b?: string | null): number {
  return (a ?? '').localeCompare(b ?? '', 'vi', { numeric: true });
}
