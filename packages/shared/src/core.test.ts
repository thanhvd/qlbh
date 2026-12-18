import { describe, expect, it } from 'vitest';
import {
  compareToPrev,
  customerSearchText,
  debtColor,
  debtStatus,
  fold,
  formatVnd,
  matches,
  mostUsedSlot,
  normalizeLocation,
  orderTotals,
  parseOrderMessage,
  parseSlot,
  resolvePrice,
  slotLabel,
  splitRoomLocation,
  toMainQty,
  validatePrice,
} from './index';

describe('text', () => {
  it('tìm không dấu', () => {
    expect(fold('Ngô nếp Đỏ')).toBe('ngo nep do');
    expect(matches('Ngô nếp', 'ngo nep')).toBe(true);
    expect(matches('Cánh gà nướng', 'canh ga')).toBe(true);
    expect(matches('Cánh gà nướng', 'ngo')).toBe(false);
  });
  it('tìm khách theo mọi địa chỉ', () => {
    const c = { name: 'C Mi', aliases: ['Mi béo'], locationCode: 'H2', room: '707', phone: null, addresses: [{ locationCode: 'H31', room: '1203' }] };
    expect(matches(customerSearchText(c), '1203')).toBe(true);
    expect(matches(customerSearchText(c), 'mi h31')).toBe(true);
    expect(matches(customerSearchText(c), 'beo 707')).toBe(true);
    expect(matches(customerSearchText({ ...c, addresses: [] }), '1203')).toBe(false);
  });
  it('chuẩn hoá tòa và tách phòng', () => {
    expect(normalizeLocation('H3.1')).toBe('H31');
    expect(normalizeLocation('HH4')).toBe('H4');
    expect(normalizeLocation('h 2')).toBe('H2');
    expect(normalizeLocation('cty k')).toBe('CTY K');
    expect(splitRoomLocation('2404h2')).toEqual({ room: '2404', location: 'H2' });
    expect(splitRoomLocation('H3.2 1503')).toEqual({ room: '1503', location: 'H32' });
    expect(splitRoomLocation('Chị Mi')).toBeNull();
  });
});

describe('time', () => {
  it('ca', () => {
    expect(parseSlot('6h30')).toBe(390);
    expect(parseSlot('06:15')).toBe(375);
    expect(parseSlot('7h')).toBe(420);
    expect(parseSlot('abc')).toBeNull();
    expect(slotLabel(390)).toBe('6h30');
    expect(slotLabel(360)).toBe('6h');
  });
  it('ca hay dùng', () => {
    // 1 đơn đầu ca 6h rồi 5 đơn 6h30 + 2 đơn 6h → 6h30
    expect(mostUsedSlot([{ slotMinutes: 360, count: 3, lastDate: '2026-12-12' }, { slotMinutes: 390, count: 5, lastDate: '2026-12-10' }])).toBe(390);
    // hoà 2–2 → ca có đơn gần nhất
    expect(mostUsedSlot([{ slotMinutes: 360, count: 2, lastDate: '2026-12-10' }, { slotMinutes: 420, count: 2, lastDate: '2026-12-12' }])).toBe(420);
    expect(mostUsedSlot([{ slotMinutes: 420, count: 2, lastDate: '2026-12-12' }, { slotMinutes: 360, count: 2, lastDate: '2026-12-10' }])).toBe(420);
    // đơn huỷ đã bị lọc ở truy vấn; chỉ còn 1 đơn 6h
    expect(mostUsedSlot([{ slotMinutes: 360, count: 1, lastDate: '2026-12-01' }])).toBe(360);
    expect(mostUsedSlot([])).toBeNull();
  });
});

describe('money', () => {
  const rows = [
    { productId: 1, tier: 'retail' as const, effectiveFrom: '2026-11-01', price: 25000, profit: 8000 },
    { productId: 1, tier: 'retail' as const, effectiveFrom: '2026-11-19', price: 22500, profit: 6000 },
    { productId: 1, tier: 'wholesale' as const, effectiveFrom: '2026-11-01', price: 20000, profit: 3000 },
  ];
  it('giá hiệu lực theo ngày đơn', () => {
    expect(resolvePrice(rows, 1, '2026-11-18')?.price).toBe(25000);
    expect(resolvePrice(rows, 1, '2026-11-19')?.price).toBe(22500);
    expect(resolvePrice(rows, 1, '2026-10-30')).toBeNull();
    expect(resolvePrice(rows, 1, '2026-11-20', 'wholesale')?.price).toBe(20000);
    expect(resolvePrice(rows.slice(0, 2), 1, '2026-11-20', 'wholesale')?.price).toBe(22500);
  });
  it('tổng đơn cộng điều chỉnh vào cả doanh thu và lãi', () => {
    expect(
      orderTotals(
        [
          { qty: 3, unitPrice: 14000, unitProfit: 5000 },
          { qty: 0.5, unitPrice: 17000, unitProfit: 4000 },
        ],
        -500,
      ),
    ).toEqual({ total: 42000 + 8500 - 500, profit: 15000 + 2000 - 500 });
    expect(formatVnd(14000)).toBe('14.000đ');
  });
  it('kiểm tra giá', () => {
    expect(validatePrice(0, 0).errors).toHaveLength(1);
    expect(validatePrice(10000, 12000).errors).toHaveLength(1);
    expect(validatePrice(10000, 500).warnings[0]).toMatch(/thấp/);
    expect(validatePrice(10000, 4000)).toEqual({ errors: [], warnings: [] });
  });
});

describe('debt', () => {
  const base = { date: '2026-11-20', deliveryStatus: 'pending' as const, paid: false, reminderCount: 0 };
  it('trạng thái nợ', () => {
    expect(debtStatus(base, '2026-11-20')).toBe('notDelivered');
    expect(debtStatus(base, '2026-11-21')).toBe('owing');
    expect(debtStatus({ ...base, deliveryStatus: 'delivered' }, '2026-11-20')).toBe('owing');
    expect(debtStatus({ ...base, paid: true }, '2026-11-25')).toBe('paid');
    expect(debtStatus({ ...base, deliveryStatus: 'cancelled' }, '2026-11-25')).toBe('cancelled');
  });
  it('màu', () => {
    expect(debtColor({ ...base, reminderCount: 2 }, '2026-11-25')).toBe('pink');
    expect(debtColor({ ...base, reminderCount: 3 }, '2026-11-25')).toBe('red');
    expect(debtColor(base, '2026-11-25')).toBe('none');
    expect(debtColor(base, '2026-11-20')).toBe('grey');
  });
});

describe('parseOrderMessage', () => {
  const products = [
    { id: 1, name: 'Ngô nếp' },
    { id: 2, name: 'Ngô ngọt' },
    { id: 3, name: 'Cánh gà nướng' },
  ];
  it('tách khách, phòng, tòa, món', () => {
    expect(parseOrderMessage('C Mi 707 H2 2 ngô nếp 1 cánh', products)).toEqual({
      name: 'C Mi',
      room: '707',
      location: 'H2',
      items: [
        { qty: 2, text: 'ngô nếp', productId: 1 },
        { qty: 1, text: 'cánh', productId: 3 },
      ],
    });
    expect(parseOrderMessage('Lan 2404h2 3 ngo ngot', products)).toMatchObject({
      name: 'Lan',
      room: '2404',
      location: 'H2',
      items: [{ qty: 3, productId: 2 }],
    });
  });
});

describe('đơn vị phụ', () => {
  it('quy đổi ra đơn vị chính, làm tròn 3 chữ số', () => {
    expect(toMainQty(3, 0.1)).toBe(0.3);
    expect(toMainQty(7, 0.1)).toBe(0.7); // 7 × 0,1 = 0,7000000000000001
    expect(toMainQty(1, 1 / 3)).toBe(0.333);
  });
});

describe('so sánh kỳ trước', () => {
  it('số ngày bán và tiền chưa thu', () => {
    expect(compareToPrev(20, 16)).toBe('▲ 25% so với kỳ trước');
    expect(compareToPrev(500000, 400000)).toBe('▲ 25% so với kỳ trước');
    expect(compareToPrev(300000, 400000)).toBe('▼ 25% so với kỳ trước');
  });
  it('% lãi bằng điểm phần trăm', () => {
    expect(compareToPrev(42.9, 40, 'points')).toBe('▲ 2,9 điểm % so với kỳ trước');
    expect(compareToPrev(38.5, 40, 'points')).toBe('▼ 1,5 điểm % so với kỳ trước');
  });
  it('kỳ trước không có đơn → không so sánh', () => {
    expect(compareToPrev(100000, 0)).toBe('');
    expect(compareToPrev(42.9, 0, 'points')).toBe('');
  });
});
