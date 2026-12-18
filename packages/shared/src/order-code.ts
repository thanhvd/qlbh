// Mã đơn PTN-YYMMDD-NNNN: YYMMDD = ngày giao lúc cấp, NNNN = số thứ tự trong ngày (vượt 9999 thì in đủ số).
const CODE_RE = /^PTN-(\d{6})-(\d{4,})$/;

/** ("2026-12-11", 3) → "PTN-261211-0003". */
export const formatOrderCode = (date: string, n: number) => `PTN-${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}-${String(n).padStart(4, '0')}`;

/** "PTN-261211-0003" → { date: "2026-12-11", n: 3 }; sai dạng → null. */
export function parseOrderCode(code: string): { date: string; n: number } | null {
  const m = code.trim().toUpperCase().match(CODE_RE);
  if (!m) return null;
  const date = `20${m[1].slice(0, 2)}-${m[1].slice(2, 4)}-${m[1].slice(4, 6)}`;
  const d = new Date(`${date}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return null;
  const n = Number(m[2]);
  return n > 0 ? { date, n } : null;
}
