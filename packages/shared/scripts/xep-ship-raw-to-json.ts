// Chuyển dữ liệu đọc từ Google Sheet (Sheets API, giá trị hiển thị) sang file mẫu cho dispatch-real-days.test.ts.
// Chạy: node packages/shared/scripts/xep-ship-raw-to-json.ts <thư mục raw> [thư mục ra = src/fixtures/xep-ship]
// Mỗi file raw <YYYY-MM-DD>.json: date, params (XẾP SHIP A3:C13), buildings (F3:H8), results (từ dòng 15), orders (SỔ ĐƠN của ngày).
// Tên khách đổi thành mã K1, K2… theo thứ tự xuất hiện; bỏ món, tiền, mã đơn (thuật toán không dùng).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSlot } from '../src/time.ts';

const [rawDir, outDir = join(import.meta.dirname, '../src/fixtures/xep-ship')] = process.argv.slice(2);
if (!rawDir) throw new Error('Thiếu thư mục raw');
const NONE = '(chưa xếp ca)';

for (const f of readdirSync(rawDir).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
  const d = JSON.parse(readFileSync(join(rawDir, f), 'utf8'));
  const p: string[][] = d.params;
  const num = (i: number) => Number(p[i][1]);
  const shippers = p[1]
    .slice(1)
    .filter(Boolean)
    .map((name, i) => ({ id: i + 1, name, priority: i + 1, acceptBefore: parseSlot(p[2][i + 1]), acceptFrom: parseSlot(p[3][i + 1]) }));
  const settings = {
    mergeWindow: num(4),
    sameBuildingDiscount: num(5),
    minMinutes: num(6),
    returnHome: num(7),
    defaultMinutes: num(8),
    maxConcurrent: num(9),
    maxPerTrip: num(10),
  };
  const locations = (d.buildings as string[][])
    .slice(1)
    .filter((b) => b[0])
    .map((b) => ({ code: b[0], minutes: Number(b[1]), far: b[2].trim().toLowerCase() !== 'gần' }));

  const results = (d.results as string[][]).slice(1);
  if (results.some((r) => !/\(\d+\.\d+\)$/.test(r[0]))) {
    console.log(`${d.date}: bỏ qua — công thức không ra nhãn (${results.find((r) => !/\(\d+\.\d+\)$/.test(r[0]))![0]})`);
    continue;
  }
  const key = (ca: string, toa: string, phong: string, khach: string) => [ca || NONE, toa, phong, khach].join('|');
  const byKey = new Map(results.map((r) => [key(r[4], r[5], r[6], r[7]), r]));

  // Một điểm giao = ca + tòa + phòng + khách, theo thứ tự xuất hiện đầu tiên trong SỔ ĐƠN.
  const codes = new Map<string, string>();
  const seen = new Set<string>();
  const stops: string[] = [];
  for (const o of d.orders as Record<string, string>[]) {
    if (!o['Món']) continue;
    const k = key(o['Ca'], o['Tòa'], o['Phòng'], o['Khách hàng']);
    if (seen.has(k)) continue;
    seen.add(k);
    const r = byKey.get(k);
    if (!r) throw new Error(`${d.date}: không thấy kết quả cho ${k}`);
    if (!codes.has(o['Khách hàng'])) codes.set(o['Khách hàng'], `K${codes.size + 1}`);
    const stop = {
      customer: codes.get(o['Khách hàng']),
      slot: parseSlot(o['Ca']),
      location: o['Tòa'] || null,
      room: o['Phòng'] || null,
      expected: [r[0], Number(r[11]), Number(r[12])],
    };
    stops.push(`    ${JSON.stringify(stop)}`);
  }
  if (stops.length !== results.length) throw new Error(`${d.date}: ${stops.length} điểm giao, công thức có ${results.length} dòng`);

  const head = JSON.stringify({ date: d.date, shippers, settings, locations }, null, 2).replace(/\n}$/, '');
  writeFileSync(join(outDir, f), `${head},\n  "stops": [\n${stops.join(',\n')}\n  ]\n}\n`);
  console.log(`${d.date}: ${stops.length} điểm giao`);
}
