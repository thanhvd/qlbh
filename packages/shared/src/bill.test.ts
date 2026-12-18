import { describe, expect, it } from 'vitest';
import { BillOrder, buildBills, shortLabelOf } from './index';

const shippers = [
  { id: 3, name: 'Phượng', priority: 3 },
  { id: 1, name: 'Thành', priority: 1 },
  { id: 2, name: 'Lâm', priority: 2, shortLabel: 'Lm' },
];
let n = 0;
const order = (p: Partial<BillOrder> = {}): BillOrder => ({
  id: ++n,
  code: `PTN-261211-${String(n).padStart(4, '0')}`,
  slotMinutes: 390,
  customerName: `Khách ${n}`,
  locationCode: 'H2',
  room: '2601',
  note: null,
  total: 50000,
  pickup: false,
  items: [{ name: 'Bánh đúc', qty: 2 }],
  ...p,
});

describe('bill giao hàng', () => {
  it('nhãn viết tắt: mặc định chữ cái đầu viết hoa, nhãn riêng nếu có', () => {
    expect(shortLabelOf({ name: ' thành ' })).toBe('T');
    expect(shortLabelOf({ name: 'Ấn' })).toBe('Ấ');
    expect(shortLabelOf({ name: 'Tâm', shortLabel: ' Tm ' })).toBe('Tm');
    expect(shortLabelOf({ name: 'Tâm', shortLabel: '' })).toBe('T');
  });

  it('thứ tự: người ship theo ưu tiên → lượt → đơn; chưa xếp ship sau; Tự lấy cuối', () => {
    const [p11, t21, t12, t11, l11, free, unA, unB] = [order(), order(), order(), order(), order(), order({ pickup: true, slotMinutes: 360 }), order({ slotMinutes: null }), order({ slotMinutes: 420, locationCode: 'A1' })];
    const stops = [
      { orderId: p11.id, shipperId: 3, shipperTrip: 1, seq: 1 },
      { orderId: t21.id, shipperId: 1, shipperTrip: 2, seq: 1 },
      { orderId: t12.id, shipperId: 1, shipperTrip: 1, seq: 2 },
      { orderId: t11.id, shipperId: 1, shipperTrip: 1, seq: 1 },
      { orderId: l11.id, shipperId: 2, shipperTrip: 1, seq: 1 },
    ];
    const bills = buildBills({ orders: [free, unA, p11, t21, unB, t12, l11, t11], stops, shippers });
    expect(bills.map((b) => b.shipLabel)).toEqual(['T1.1', 'T1.2', 'T2.1', 'Lm1.1', 'P1.1', '', '', 'Tự lấy']);
    expect(bills.slice(5).map((b) => b.orderId)).toEqual([unB.id, unA.id, free.id]);
  });

  it('ngày chưa xếp ship: ca (chưa có ca cuối), tòa, phòng; Tự lấy cuối', () => {
    const a = order({ slotMinutes: 420, locationCode: 'H2', room: '1205' });
    const b = order({ slotMinutes: 420, locationCode: 'H2', room: '903' });
    const c = order({ slotMinutes: 420, locationCode: 'A1', room: '2001' });
    const d = order({ slotMinutes: null });
    const e = order({ slotMinutes: 375, pickup: true });
    const f = order({ slotMinutes: 375 });
    expect(buildBills({ orders: [e, d, a, b, c, f], shippers }).map((x) => x.orderId)).toEqual([f.id, c.id, b.id, a.id, d.id, e.id]);
  });

  it('đầu bill: ca và nhãn viết tắt; chưa có ca', () => {
    const o = order({ slotMinutes: 420 });
    const [b] = buildBills({ orders: [o], stops: [{ orderId: o.id, shipperId: 3, shipperTrip: 2, seq: 3 }], shippers });
    expect([b.slotText, b.shipLabel]).toEqual(['Ca 7h', 'P2.3']);
    expect(buildBills({ orders: [order({ slotMinutes: 375 })], shippers })[0].slotText).toBe('Ca 6h15');
    expect(buildBills({ orders: [order({ slotMinutes: null })], shippers })[0].slotText).toBe('Chưa xếp ca');
  });

  it('thân bill: mỗi món một dòng, Căn/Tòa, số tiền, ghi chú giữ xuống dòng', () => {
    const o = order({
      customerName: 'Hoài Trần',
      items: [
        { name: 'Bánh đúc', qty: 2 },
        { name: 'Chả cốm', qty: 1 },
        { name: 'Giò', qty: 0.5 },
      ],
      total: 50000,
      note: 'Giao 6h20\nĐể cửa',
    });
    const [b] = buildBills({ orders: [o], shippers });
    expect(b).toMatchObject({
      code: o.code,
      items: ['Bánh đúc ×2', 'Chả cốm ×1', 'Giò ×0,5'],
      customer: 'Hoài Trần',
      place: '2601 – H2',
      total: '50.000đ',
      note: 'Giao 6h20\nĐể cửa',
    });
  });

  it('điểm ngoài chung cư chỉ ghi mã một lần', () => {
    expect(buildBills({ orders: [order({ locationCode: 'SA01', room: null })], shippers })[0].place).toBe('SA01');
    expect(buildBills({ orders: [order({ locationCode: 'SA01', room: 'SA01' })], shippers })[0].place).toBe('SA01');
  });
});
