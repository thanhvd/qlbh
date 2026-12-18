import { describe, expect, it } from 'vitest';
import { availableOn, lotStatus, simulateStock, StockInput, StockLot } from './index';

// Theo các scenario trong specs/inventory và specs/prep.
const CG = 'product:1'; // Chân gà sả tắc
const lot = (id: number, key: string, date: string, qty: number, expDate: string | null, mfgDate = date): StockLot => ({
  id, key, date, mfgDate, expDate, qty,
});
const rem = (input: StockInput, until: string, key: string) => {
  const s = simulateStock(input, until).get(key)!;
  return { lots: Object.fromEntries(s.remaining), deficit: s.deficit };
};

describe('FEFO', () => {
  const base = (orderQty: number): StockInput => ({
    lots: [lot(15, CG, '2026-12-14', 30, '2026-12-22'), lot(18, CG, '2026-12-18', 40, '2026-12-26')],
    adjusts: [{ lotId: 15, date: '2026-12-19', kind: 'count', qty: 6 }],
    outs: [{ key: CG, date: '2026-12-20', qty: orderQty }],
  });

  it('bán lô hết hạn sớm nhất trước', () => {
    expect(rem(base(10), '2026-12-20', CG)).toEqual({ lots: { 15: 0, 18: 36 }, deficit: 0 });
  });

  it('sửa đơn thì tồn tự đúng', () => {
    expect(rem(base(4), '2026-12-20', CG)).toEqual({ lots: { 15: 2, 18: 40 }, deficit: 0 });
  });

  it('không lấy từ lô vào kho sau ngày bán', () => {
    const input: StockInput = {
      lots: [lot(1, CG, '2026-12-10', 5, null), lot(2, CG, '2026-12-14', 30, null)],
      adjusts: [],
      outs: [{ key: CG, date: '2026-12-10', qty: 3 }],
    };
    expect(rem(input, '2026-12-14', CG).lots).toEqual({ 1: 2, 2: 30 });
  });

  it('HSD trống xếp cuối', () => {
    const input: StockInput = {
      lots: [lot(1, CG, '2026-12-10', 5, null), lot(2, CG, '2026-12-10', 5, '2026-12-30')],
      adjusts: [],
      outs: [{ key: CG, date: '2026-12-11', qty: 3 }],
    };
    expect(rem(input, '2026-12-11', CG).lots).toEqual({ 1: 5, 2: 2 });
  });
});

describe('trong một ngày: nhập → ra → huỷ/kiểm kê', () => {
  it('nhập rồi nấu cùng ngày', () => {
    const input: StockInput = {
      lots: [lot(1, 'ingredient:1', '2026-12-18', 5, null)],
      adjusts: [],
      outs: [{ key: 'ingredient:1', date: '2026-12-18', qty: 3 }],
    };
    expect(rem(input, '2026-12-18', 'ingredient:1')).toEqual({ lots: { 1: 2 }, deficit: 0 });
  });

  it('huỷ 2 hộp hỏng', () => {
    const input: StockInput = {
      lots: [lot(15, CG, '2026-12-14', 6, '2026-12-22')],
      adjusts: [{ lotId: 15, date: '2026-12-19', kind: 'discard', qty: 2 }],
      outs: [],
    };
    expect(rem(input, '2026-12-18', CG).lots).toEqual({ 15: 6 });
    expect(rem(input, '2026-12-19', CG).lots).toEqual({ 15: 4 });
  });

  it('huỷ cả lô (count 0) giữ 0 kể cả khi đơn cũ bị xoá', () => {
    const withOrder: StockInput = {
      lots: [lot(15, CG, '2026-12-14', 6, '2026-12-22')],
      adjusts: [{ lotId: 15, date: '2026-12-22', kind: 'count', qty: 0 }],
      outs: [{ key: CG, date: '2026-12-20', qty: 4 }],
    };
    expect(rem(withOrder, '2026-12-22', CG).lots).toEqual({ 15: 0 });
    expect(rem({ ...withOrder, outs: [] }, '2026-12-22', CG).lots).toEqual({ 15: 0 });
  });

  it('kiểm kê là số còn cuối ngày, bán sau đó trừ tiếp', () => {
    const input: StockInput = {
      lots: [lot(18, CG, '2026-12-18', 40, '2026-12-26')],
      adjusts: [{ lotId: 18, date: '2026-12-19', kind: 'count', qty: 37 }],
      outs: [
        { key: CG, date: '2026-12-19', qty: 2 },
        { key: CG, date: '2026-12-20', qty: 5 },
      ],
    };
    expect(rem(input, '2026-12-19', CG).lots).toEqual({ 18: 37 });
    expect(rem(input, '2026-12-20', CG).lots).toEqual({ 18: 32 });
  });
});

describe('lô hết hạn và phần thiếu', () => {
  const BD = 'product:2'; // Bánh đúc
  const input: StockInput = {
    lots: [lot(1, BD, '2026-12-18', 40, '2026-12-18'), lot(2, BD, '2026-12-20', 40, '2026-12-20')],
    adjusts: [],
    outs: [
      { key: BD, date: '2026-12-18', qty: 35 },
      { key: BD, date: '2026-12-19', qty: 3 },
    ],
  };

  it('lô hết hạn không nhận lượng ra, phần thiếu thành tồn âm', () => {
    expect(rem(input, '2026-12-19', BD)).toEqual({ lots: { 1: 5 }, deficit: 3 });
  });

  it('ghi nấu muộn bù phần thiếu', () => {
    expect(rem(input, '2026-12-20', BD)).toEqual({ lots: { 1: 5, 2: 37 }, deficit: 0 });
    expect(availableOn(input, '2026-12-20').get(BD)).toBe(37);
  });

  it('mặt hàng chưa có lô thì không có trong kết quả', () => {
    const s = simulateStock({ lots: [], adjusts: [], outs: [{ key: 'ingredient:9', date: '2026-12-18', qty: 1 }] }, '2026-12-18');
    expect(s.has('ingredient:9')).toBe(false);
  });
});

describe('tồn dùng được cho Soạn hàng', () => {
  it('chân gà còn 8 trong lô còn hạn', () => {
    const input: StockInput = {
      lots: [lot(15, CG, '2026-12-14', 30, '2026-12-22')],
      adjusts: [],
      outs: [
        { key: CG, date: '2026-12-15', qty: 22 },
        { key: CG, date: '2026-12-20', qty: 25 }, // đơn của chính ngày xem: chưa trừ
      ],
    };
    expect(availableOn(input, '2026-12-20').get(CG)).toBe(8);
  });

  it('ngô hôm qua còn hạn, ngô hôm kia đã hết hạn', () => {
    const NGO = 'product:3';
    const input: StockInput = {
      lots: [lot(1, NGO, '2026-12-18', 40, '2026-12-19'), lot(2, NGO, '2026-12-19', 40, '2026-12-20')],
      // Kiểm kê cuối 19/12: lô 18/12 còn 3 (HSD 19/12), lô 19/12 còn 6 (HSD 20/12).
      adjusts: [
        { lotId: 1, date: '2026-12-19', kind: 'count', qty: 3 },
        { lotId: 2, date: '2026-12-19', kind: 'count', qty: 6 },
      ],
      outs: [{ key: NGO, date: '2026-12-19', qty: 71 }],
    };
    expect(availableOn(input, '2026-12-20').get(NGO)).toBe(6);
  });

  it('nấu đủ trong ngày', () => {
    const input: StockInput = { lots: [lot(1, 'product:2', '2026-12-20', 45, '2026-12-20')], adjusts: [], outs: [] };
    expect(availableOn(input, '2026-12-20').get('product:2')).toBe(45);
  });
});

describe('trạng thái lô', () => {
  it('sắp hết hạn, hết hạn, hết hàng, không hạn', () => {
    expect(lotStatus({ expDate: '2026-12-22' }, 6, '2026-12-20')).toBe('expiring');
    expect(lotStatus({ expDate: '2026-12-22' }, 6, '2026-12-23')).toBe('expired');
    expect(lotStatus({ expDate: '2026-12-26' }, 6, '2026-12-20')).toBe('ok');
    expect(lotStatus({ expDate: '2026-12-22' }, 0, '2026-12-23')).toBe('empty');
    expect(lotStatus({ expDate: null }, 1, '2030-01-01')).toBe('ok');
  });
});
