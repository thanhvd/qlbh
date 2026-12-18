import { describe, expect, it } from 'vitest';
import { dispatch, DispatchLocation, DispatchOrder, DispatchShipper, matchStats, shipperAccepts } from './dispatch';

const LOCS: DispatchLocation[] = [
  { code: 'H1', minutes: 20, far: true },
  { code: 'H2', minutes: 10, far: true },
  { code: 'H31', minutes: 10, far: false },
  { code: 'H32', minutes: 5, far: false },
  { code: 'H4', minutes: 15, far: true },
];
const THANH: DispatchShipper = { id: 1, name: 'Thành', priority: 1, acceptBefore: null, acceptFrom: null };
const LAM: DispatchShipper = { id: 2, name: 'Lâm', priority: 2, acceptBefore: 390, acceptFrom: 1170 };
const PHUONG: DispatchShipper = { id: 3, name: 'Phượng', priority: 3, acceptBefore: null, acceptFrom: 390 };
const SHIPPERS = [THANH, LAM, PHUONG];

const o = (id: number, slot: number | null, location: string, room: string): DispatchOrder => ({
  id,
  slotMinutes: slot,
  location,
  room,
});

const labels = (r: ReturnType<typeof dispatch>) =>
  Object.fromEntries(r.stops.map((s) => [s.orderId, s.label]));

describe('shipperAccepts', () => {
  it('Lâm: trước 6h30 hoặc từ 19h30; Phượng: từ 6h30', () => {
    expect(shipperAccepts(LAM, 375)).toBe(true);
    expect(shipperAccepts(LAM, 390)).toBe(false);
    expect(shipperAccepts(LAM, 1170)).toBe(true);
    expect(shipperAccepts(PHUONG, 375)).toBe(false);
    expect(shipperAccepts(PHUONG, 420)).toBe(true);
    expect(shipperAccepts(THANH, 0)).toBe(true);
  });
});

describe('dispatch', () => {
  const orders = [
    o(1, 360, 'H1', '1201'),
    o(2, 360, 'H32', '505'),
    o(3, 375, 'H1', '1505'),
    o(4, 375, 'H31', '707'),
    o(5, 420, 'H2', '707'),
    o(6, 420, 'H2', '1204'),
    o(7, 420, 'H4', '302'),
    o(8, null, 'H2', '900'), // đơn không có ca
  ];
  const r = dispatch({ orders, locations: LOCS, shippers: SHIPPERS });

  it('gộp ca trong 15 phút thành một lượt, đơn chưa có ca là lượt cuối', () => {
    expect(r.trips.map((t) => t.slots)).toEqual([[360, 375], [420], [null]]);
  });

  it('chọn 2 người có mặt đầu tiên theo ưu tiên', () => {
    expect(r.trips[0].active).toEqual([1, 2]); // 6h: Thành + Lâm
    expect(r.trips[1].active).toEqual([1, 3]); // 7h: Thành + Phượng
  });

  it('gán và đánh nhãn giống cách chủ shop xếp', () => {
    expect(labels(r)).toEqual({
      1: 'Thành (1.1)',
      3: 'Thành (1.2)', // cùng tòa H1 → cùng người
      2: 'Lâm (1.1)', // tòa gần → người ít tải; H32 (5') giao trước H31
      4: 'Lâm (1.2)',
      5: 'Thành (2.1)',
      6: 'Thành (2.2)',
      7: 'Thành (2.3)', // tòa xa → người ưu tiên đầu còn vừa
      8: 'Thành (3.1)', // không có ca → Thành
    });
  });

  it('tính phút: cùng tòa bớt 5, lũy kế, giờ dự kiến', () => {
    const s = (id: number) => r.stops.find((x) => x.orderId === id)!;
    expect([s(1).minutes, s(3).minutes, s(3).cumulative]).toEqual([20, 15, 35]);
    expect(s(3).eta).toBe(360 + 35);
    expect(s(3).returnAfter).toBe(true);
    expect([s(5).minutes, s(6).minutes, s(7).minutes, s(7).cumulative]).toEqual([10, 5, 15, 30]);
    expect(s(8).eta).toBeNull();
  });

  it('tóm tắt theo người ship gồm phút quay về', () => {
    const thanh = r.summary.find((x) => x.shipperId === 1)!;
    expect(thanh).toMatchObject({ trips: 3, orders: 6, totalMinutes: 40 + 35 + 15, longestTrip: 40 });
  });

  it('vượt trần → chuyển người khác, không ai vừa → cờ quá trần', () => {
    const many = [1, 2, 3, 4, 5].map((i) => o(i, 360, 'H1', String(100 * i)));
    const res = dispatch({ orders: many, locations: LOCS, shippers: SHIPPERS });
    const by = Object.fromEntries(res.stops.map((s) => [s.orderId, s]));
    expect([1, 2, 3, 4, 5].map((i) => by[i].shipperId)).toEqual([1, 1, 2, 2, 1]);
    expect(by[5].overCap).toBe(true);
    expect(res.summary[0].warnings[0]).toMatch(/vượt trần/);
  });

  it('đơn ghim giữ người ship khi xếp lại', () => {
    const res = dispatch({ orders, locations: LOCS, shippers: SHIPPERS, pins: [{ orderId: 7, shipperId: 3 }] });
    const s7 = res.stops.find((x) => x.orderId === 7)!;
    expect(s7).toMatchObject({ shipperId: 3, manual: true, label: 'Phượng (1.1)' });
  });

  it('tòa chưa khai báo dùng 20 phút, Xa', () => {
    const res = dispatch({ orders: [o(1, 360, 'SA01', '')], locations: LOCS, shippers: SHIPPERS });
    expect(res.stops[0]).toMatchObject({ shipperId: 1, minutes: 20 });
  });
});

describe('matchStats', () => {
  const st = (orderId: number, shipperId: number, label: string, autoLabel: string | null, autoShipperId: number | null = shipperId) => ({
    orderId,
    shipperId,
    label,
    autoShipperId,
    autoLabel,
    manual: false,
  });
  const auto = [st(1, 1, 'Thành (1.1)', 'Thành (1.1)'), st(2, 1, 'Thành (1.2)', 'Thành (1.2)'), st(3, 2, 'Phượng (1.1)', 'Phượng (1.1)'), st(4, 2, 'Phượng (1.2)', 'Phượng (1.2)')];
  const swapped = [st(1, 1, 'Thành (1.2)', 'Thành (1.1)'), st(2, 1, 'Thành (1.1)', 'Thành (1.2)'), auto[2], auto[3]];

  it('đổi thứ tự hai đơn rồi chốt: 4 điểm giao, 4 trùng người, 2 trùng nhãn; lấy bản final cuối của ngày', () => {
    const r = matchStats([
      { date: '2026-11-20', kind: 'auto', stops: auto },
      { date: '2026-11-20', kind: 'final', stops: auto },
      { date: '2026-11-20', kind: 'manual', stops: swapped },
      { date: '2026-11-20', kind: 'final', stops: [...swapped, st(5, 2, 'Phượng (1.3)', null, null)] },
    ]);
    expect(r.days).toEqual([{ date: '2026-11-20', stops: 4, sameShipper: 4, sameLabel: 2 }]);
    expect(r.total).toEqual({ stops: 4, sameShipper: 4, sameLabel: 2 });
  });

  it('ngày chưa chốt không có dòng; tổng cộng các ngày', () => {
    const r = matchStats([
      { date: '2026-11-21', kind: 'auto', stops: auto },
      { date: '2026-11-22', kind: 'final', stops: auto },
      { date: '2026-11-20', kind: 'final', stops: [st(1, 2, 'Phượng (1.1)', 'Thành (1.1)', 1)] },
    ]);
    expect(r.days.map((d) => d.date)).toEqual(['2026-11-20', '2026-11-22']);
    expect(r.total).toEqual({ stops: 5, sameShipper: 4, sameLabel: 4 });
  });
});
