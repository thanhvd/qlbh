/** 390 → "6h30", 360 → "6h", null → "Chưa xếp ca". */
export function slotLabel(minutes: number | null | undefined): string {
  if (minutes == null) return 'Chưa xếp ca';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/** "6h30" | "6:30" | "06:30" | "6h" | "19h30" → phút trong ngày. Không đọc được → null. */
export function parseSlot(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = String(raw).trim().toLowerCase().match(/^(\d{1,2})\s*[h:g]\s*(\d{1,2})?\s*(?:p|')?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Ca hay dùng: ca nhiều đơn nhất, hoà thì ca có đơn gần nhất (`lastDate` YYYY-MM-DD); không có → null. */
export function mostUsedSlot(rows: { slotMinutes: number; count: number; lastDate: string }[]): number | null {
  let best: (typeof rows)[number] | undefined;
  for (const r of rows) if (!best || r.count > best.count || (r.count === best.count && r.lastDate > best.lastDate)) best = r;
  return best?.slotMinutes ?? null;
}

/** "HH:MM" cho input type=time. */
export function minutesToHHMM(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Ngày dạng YYYY-MM-DD → "dd/mm/yyyy". */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Ngày hôm nay theo Asia/Ho_Chi_Minh, YYYY-MM-DD. */
export function todayVN(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso.slice(0, 10)) - Date.parse(fromIso.slice(0, 10))) / 86_400_000);
}
