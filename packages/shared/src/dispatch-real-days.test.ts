// Kiểm thử chấp nhận: mọi ngày có dữ liệu thật (fixtures/xep-ship/*.json, sinh bằng scripts/xep-ship-raw-to-json.ts)
// phải cho đúng nhãn, phút, lũy kế như công thức XẾP SHIP. Thêm ngày = thêm file, không sửa test.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dispatch, DispatchLocation, DispatchSettings, DispatchShipper } from './dispatch';

interface Day {
  date: string;
  shippers: DispatchShipper[];
  settings: DispatchSettings;
  locations: DispatchLocation[];
  stops: { customer: string; slot: number | null; location: string | null; room: string | null; expected: [string, number, number] }[];
}

const dir = join(__dirname, 'fixtures/xep-ship');
const days: Day[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

describe('khớp công thức XẾP SHIP trên mọi ngày có dữ liệu', () => {
  it('có dữ liệu từ 21/10/2026', () => {
    expect(days[0].date).toBe('2026-10-21');
    expect(days.length).toBeGreaterThanOrEqual(41);
  });

  it.each(days.map((d) => [d.date, d] as const))('%s', (_, d) => {
    // id = thứ tự trong SỔ ĐƠN, như app đưa đơn theo thứ tự tạo.
    const r = dispatch({
      orders: d.stops.map((s, i) => ({ id: i + 1, slotMinutes: s.slot, location: s.location, room: s.room })),
      locations: d.locations,
      shippers: d.shippers,
      settings: d.settings,
    });
    const got = d.stops.map((s, i) => {
      const st = r.stops.find((x) => x.orderId === i + 1)!;
      return [s.customer, st.label, st.minutes, st.cumulative];
    });
    expect(got).toEqual(d.stops.map((s) => [s.customer, ...s.expected]));
  });
});
