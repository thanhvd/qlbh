// Kiểm thử chấp nhận: dữ liệu thật ngày 20/11/2026 từ SỔ ĐƠN (23 điểm giao = ca + tòa + phòng + khách).
// Kết quả mong đợi tính tay theo đúng công thức ở sheet XẾP SHIP (ô A16), tham số B7:B13 và bảng tòa F4:H8.
import { describe, expect, it } from 'vitest';
import { dispatch, DispatchOrder } from './dispatch';

const LOCS = [
  { code: 'H1', minutes: 20, far: true },
  { code: 'H2', minutes: 10, far: true },
  { code: 'H31', minutes: 10, far: false },
  { code: 'H32', minutes: 5, far: false },
  { code: 'H4', minutes: 15, far: true },
];
const SHIPPERS = [
  { id: 1, name: 'Thành', priority: 1, acceptBefore: null, acceptFrom: null },
  { id: 2, name: 'Lâm', priority: 2, acceptBefore: 390, acceptFrom: 1170 },
  { id: 3, name: 'Phượng', priority: 3, acceptBefore: null, acceptFrom: 390 },
];

// [khách, ca (phút, null = chưa xếp ca), tòa, phòng]
const ROWS: [string, number | null, string | null, string | null][] = [
  ['Vũ Lan Hương', 390, 'H31', '1220'],
  ['Hương KIm Vũ', 390, 'H31', '1602'],
  ['Lại Thị THanh Hoa', 450, 'SA01', null],
  ['A Su Ka', 420, 'H32', '3011B'],
  ['Quang Hợp', 375, 'H31', '3312'],
  ['An AN', 390, 'H31', '906'],
  ['Minh Nguyễn', 390, 'H1', '602'],
  ['Hoài Trần', 360, 'H2', '2601'],
  ['Hằng Miu', 420, 'H2', '2807'],
  ['Nguyễn Ninh', 375, 'H1', '2007'],
  ['Thảo Phương', 375, 'H32', '2417'],
  ['Ngọc CanDy', 360, 'H1', '2105'],
  ['Hana Hannie', 360, 'H32', '1711A'],
  ['Hương Hà', 420, 'H2', '904'],
  ['Vinh Nguyễn Thị', 390, 'H31', '3002'],
  ['Mi Mi', 450, 'H2', '707'],
  ['Mai Nguyễn', 390, 'H32', '609'],
  ['Đường Phan', null, 'H4', '2004'],
  ['Thúy Hiền', null, 'SA05', null],
  ['Hồng Nguyễn', null, 'H32', '3111B'],
  ["D'Dao Hà", null, 'H32', '3003'],
  ['Thắm Nguyễn', null, 'H4', '806'],
  ['Sope Xuân', null, null, null],
];

// Nhãn, phút, lũy kế — theo công thức gốc.
const EXPECTED: Record<string, [string, number, number]> = {
  // Lượt 6h–6h15: tòa xa (H1, H2) cho Thành tới đủ 50′, tòa gần cho Lâm.
  'Hoài Trần': ['Thành (1.1)', 10, 10],
  'Ngọc CanDy': ['Thành (1.2)', 20, 30],
  'Nguyễn Ninh': ['Thành (1.3)', 15, 45],
  'Hana Hannie': ['Lâm (1.1)', 5, 5],
  'Thảo Phương': ['Lâm (1.2)', 2, 7],
  'Quang Hợp': ['Lâm (1.3)', 10, 17],
  // 6h30: Lâm không nhận, Phượng vào; H31 gom hết cho Phượng.
  'Mai Nguyễn': ['Thành (2.1)', 5, 5],
  'Minh Nguyễn': ['Thành (2.2)', 20, 25],
  'An AN': ['Phượng (1.1)', 10, 10],
  'Vũ Lan Hương': ['Phượng (1.2)', 5, 15],
  'Hương KIm Vũ': ['Phượng (1.3)', 5, 20],
  'Vinh Nguyễn Thị': ['Phượng (1.4)', 5, 25],
  // 7h
  'Hương Hà': ['Thành (3.1)', 10, 10],
  'Hằng Miu': ['Thành (3.2)', 5, 15],
  'A Su Ka': ['Phượng (2.1)', 5, 5],
  // 7h30
  'Mi Mi': ['Thành (4.1)', 10, 10],
  'Lại Thị THanh Hoa': ['Thành (4.2)', 20, 30],
  // Chưa xếp ca: chỉ Thành nhận (Lâm/Phượng có giới hạn giờ) → 1 lượt, vượt trần từ đơn thứ 4 theo thứ tự xét.
  "D'Dao Hà": ['Thành (5.1)', 5, 5],
  'Hồng Nguyễn': ['Thành (5.2)', 2, 7],
  'Thắm Nguyễn': ['Thành (5.3)', 15, 22],
  'Đường Phan': ['Thành (5.4)', 10, 32],
  'Sope Xuân': ['Thành (5.5)', 20, 52],
  'Thúy Hiền': ['Thành (5.6)', 20, 72],
};

describe('kiểm thử chấp nhận ngày 20/11 (khớp công thức XẾP SHIP)', () => {
  const orders: DispatchOrder[] = ROWS.map(([, slot, loc, room], i) => ({ id: i + 1, slotMinutes: slot, location: loc, room }));
  const r = dispatch({ orders, locations: LOCS, shippers: SHIPPERS });
  const got = Object.fromEntries(
    r.stops.map((s) => [ROWS[s.orderId - 1][0], [s.label, s.minutes, s.cumulative] as [string, number, number]]),
  );

  it('23/23 điểm giao đúng người, lượt, thứ tự, phút và lũy kế', () => {
    expect(got).toEqual(EXPECTED);
  });

  it('5 lượt: 6h–6h15, 6h30, 7h, 7h30, chưa xếp ca', () => {
    expect(r.trips.map((t) => t.slots)).toEqual([[360, 375], [390], [420], [450], [null]]);
  });

  it('tóm tắt: Thành 5 lượt, lượt chưa xếp ca vượt trần', () => {
    const t = r.summary.find((s) => s.shipperId === 1)!;
    expect(t).toMatchObject({ trips: 5, orders: 15, longestTrip: 77 });
    expect(t.warnings.some((w) => w.includes('Lượt 5') && w.includes('vượt trần'))).toBe(true);
    expect(r.summary.find((s) => s.shipperId === 2)).toMatchObject({ trips: 1, orders: 3, totalMinutes: 22 });
    expect(r.summary.find((s) => s.shipperId === 3)).toMatchObject({ trips: 2, orders: 5, totalMinutes: 30 + 10 });
  });
});
