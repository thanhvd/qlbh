import { analyze, canonicalName, detectDateFormat, detectMultiplier, normalizeAddress, orderKey, parseBool, parseCsv, parseDate, parseMoney, parseProductName } from './parse';

describe('parseCsv', () => {
  it('xử lý ngoặc kép, "" thoát, dấu phẩy/xuống dòng trong ngoặc, BOM, CRLF', () => {
    const csv = '﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n,,\n';
    expect(parseCsv(csv)).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'say "hi"', 'line1\nline2'],
      ['', '', ''],
    ]);
  });
  it('dòng cuối không có xuống dòng', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('ngày', () => {
  it('tự nhận định dạng', () => {
    expect(detectDateFormat(['10/21/2026', '11/20/2026'])).toBe('mdy');
    expect(detectDateFormat(['21/10/2026', '1/11/2026'])).toBe('dmy');
    expect(detectDateFormat(['1/2/2026', '3/4/2026'])).toBe('mdy');
  });
  it('đọc ISO, m/d, d/m, năm 2 số, kèm giờ; ngày sai → null', () => {
    expect(parseDate('2026-11-20', 'dmy')).toBe('2026-11-20');
    expect(parseDate('11/20/2026', 'mdy')).toBe('2026-11-20');
    expect(parseDate('20/11/2026', 'dmy')).toBe('2026-11-20');
    expect(parseDate('20/11/26', 'dmy')).toBe('2026-11-20');
    expect(parseDate('11/20/2026 0:00:00', 'mdy')).toBe('2026-11-20');
    expect(parseDate('20/11/2026', 'mdy')).toBeNull();
    expect(parseDate('abc', 'mdy')).toBeNull();
  });
});

describe('tiền / bool', () => {
  it('bỏ ký tự thừa, nhận phần thập phân 1–2 số', () => {
    expect(parseMoney('14.000đ')).toBe(14000);
    expect(parseMoney('14,000')).toBe(14000);
    expect(parseMoney('₫14,000.00')).toBe(14000);
    expect(parseMoney('-5.000')).toBe(-5000);
    expect(parseMoney('1.5')).toBe(1.5);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('—')).toBeNull();
  });
  it('trung vị < 1000 → ×1000', () => {
    expect(detectMultiplier([14, 25, 30, null])).toBe(1000);
    expect(detectMultiplier([14000, 25000, 30])).toBe(1);
    expect(detectMultiplier([])).toBe(1);
  });
  it('bool', () => {
    for (const v of ['TRUE', 'x', '✓', '✔', '1', 'có', 'Yes']) expect(parseBool(v)).toBe(true);
    for (const v of ['FALSE', '', '0', 'không']) expect(parseBool(v)).toBe(false);
  });
});

describe('tên món', () => {
  const today = '2026-11-27';
  it('món kèm ngày → món gốc + ngày áp dụng', () => {
    expect(parseProductName('Ngô ngọt ngày 20/11', 2026, today)).toEqual({ baseName: 'Ngô ngọt', tier: 'retail', effectiveFrom: '2026-11-20' });
    expect(parseProductName('Cánh gà 19/11', 2026, today)).toEqual({ baseName: 'Cánh gà', tier: 'retail', effectiveFrom: '2026-11-19' });
    expect(parseProductName('Cánh gà (19/11)', 2026, today).baseName).toBe('Cánh gà');
  });
  it('ngày sau hôm nay → lùi năm', () => {
    expect(parseProductName('Xôi 15/12', 2026, today).effectiveFrom).toBe('2025-12-15');
  });
  it('Sope → giá sỉ của món gốc', () => {
    expect(parseProductName('Cánh gà Sope', 2026, today)).toEqual({ baseName: 'Cánh gà', tier: 'wholesale', effectiveFrom: null });
    expect(parseProductName('sope Ngô ngọt 20/11', 2026, today)).toEqual({ baseName: 'Ngô ngọt', tier: 'wholesale', effectiveFrom: '2026-11-20' });
  });
  it('không có ngày/Sope → giữ nguyên', () => {
    expect(parseProductName('  Bánh   mì 0.5kg ', 2026, today)).toEqual({ baseName: 'Bánh mì 0.5kg', tier: 'retail', effectiveFrom: null });
  });
});

describe('khách / khoá đơn', () => {
  it('tách 2404h2 và chuẩn hoá tòa', () => {
    expect(normalizeAddress('', '2404h2')).toEqual({ locationCode: 'H2', room: '2404' });
    expect(normalizeAddress('h3.1', '1204a')).toEqual({ locationCode: 'H31', room: '1204A' });
    expect(normalizeAddress('', '')).toEqual({ locationCode: null, room: null });
  });
  it('khoá đơn ổn định với hoa/thường, khoảng trắng, cách viết ca', () => {
    const k = orderKey('2026-11-20', '6h30', 'Chị  Lan', 'H2', '2404');
    expect(k).toBe('2026-11-20|390|chi lan|H2|2404');
    expect(orderKey('2026-11-20', '6:30', 'chị lan', 'H2', '2404')).toBe(k);
  });
  it('gộp khách theo nhóm đã duyệt', () => {
    const merges = [{ keep: 'Chị Lan', merge: ['Lan'], locationCode: 'H2', room: '2404' }];
    expect(canonicalName('lan', 'H2', '2404', merges)).toBe('Chị Lan');
    expect(canonicalName('Lan', 'H1', '2404', merges)).toBe('Lan');
  });
});

describe('analyze', () => {
  const prices = 'Món,Giá bán,Lãi,ĐVT,Nhóm\nCánh gà,25,8,phần,Gà\nCánh gà Sope,20,4,,\n';
  const orders = [
    'Ngày,Ca,Khách,Tòa,Phòng,Món,SL,Đơn giá,Thành tiền,Lãi/ĐVT,Lãi,± Điều chỉnh,Ghi chú,Người ship,Đã giao,Đã thu tiền',
    '11/20/2026,6h30,Chị Lan,,2404h2,Cánh gà,2,25,50,8,16,,,A,TRUE,FALSE',
    '11/20/2026,6h30,Chị Lan,H2,2404,Ngô ngọt ngày 20/11,1,15,,5,,-5,giảm,A,TRUE,FALSE',
    '11/20/2026,6h30,Lan,H2,2404,Cánh gà,1,25,25,8,8,,,A,TRUE,TRUE',
    '11/21/2026,7h,Chị Lan,H2,2404,Cánh gà,1,25,25,8,8,,,A,TRUE,FALSE',
    'oops,,,,,Cánh gà,1,25,25,8,8,,,,,',
  ].join('\n');
  const debts = 'Ngày,Khách,Tòa,Phòng,Số lần nhắc,Ngày nhắc,Đã thu,Ngày thu,Ghi chú\n11/20/2026,Chị Lan,H2,2404,2,11/25/2026,x,11/26/2026,ck\n';

  it('gom đơn, ánh xạ món, gợi ý gộp khách, khớp nợ', () => {
    const a = analyze({ prices, orders, debts, today: '2026-11-27' });
    expect(a.dateFormat.orders).toBe('mdy');
    expect(a.moneyMultiplier).toEqual({ prices: 1000, orders: 1000 });
    expect(a.orders).toHaveLength(3);
    const first = a.orders[0];
    expect(first.key).toBe('2026-11-20|390|chi lan|H2|2404');
    expect(first.items.map((i) => [i.productName, i.amount, i.profit])).toEqual([
      ['Cánh gà', 50000, 16000],
      ['Ngô ngọt ngày 20/11', 15000, 5000],
    ]);
    expect(first.adjustment).toBe(-5000);
    expect(first.delivered).toBe(true);
    expect(a.products.map((p) => [p.sourceName, p.baseName, p.tier, p.effectiveFrom, p.price])).toEqual([
      ['Cánh gà', 'Cánh gà', 'retail', '2026-11-20', 25000],
      ['Cánh gà Sope', 'Cánh gà', 'wholesale', '2026-11-20', 20000],
      ['Ngô ngọt ngày 20/11', 'Ngô ngọt', 'retail', '2026-11-20', 15000],
    ]);
    expect(a.merges).toEqual([
      { locationCode: 'H2', room: '2404', keep: 'Chị Lan', merge: ['Lan'], names: [{ name: 'Chị Lan', orders: 2 }, { name: 'Lan', orders: 1 }] },
    ]);
    expect(a.debtByOrder.get(first.key)).toMatchObject({ reminderCount: 2, remindedAt: '2026-11-25', paid: true, paidAt: '2026-11-26' });
    expect(a.warnings).toEqual([{ file: 'orders', row: 6, message: 'Không đọc được ngày "oops"' }]);
  });
});

describe('mã đơn (cột "Mã đơn")', () => {
  const head = 'Ngày,Ca,Khách,Tòa,Phòng,Món,SL,Đơn giá,Thành tiền,Mã đơn';
  const run = (...rows: string[]) => analyze({ orders: [head, ...rows].join('\n'), today: '2026-12-18' });

  it('mã hợp lệ được giữ, chuẩn hoá chữ hoa', () => {
    const a = run('12/11/2026,6h,Hoài Trần,H2,2601,Cánh gà,1,25,25,ptn-261211-0002', '12/11/2026,6h,Hoài Trần,H2,2601,Xôi,1,15,15,PTN-261211-0002');
    expect(a.orders.map((o) => o.code)).toEqual(['PTN-261211-0002']);
    expect(a.warnings).toEqual([]);
  });
  it('mã sai dạng → cảnh báo, để trống cho cấp mới', () => {
    const a = run(...Array(13).fill(',,,,,,,,,'), '12/11/2026,6h,Lan,H2,2404,Cánh gà,1,25,25,PTN-2612-2');
    expect(a.orders[0].code).toBeNull();
    expect(a.warnings).toEqual([{ file: 'orders', row: 15, message: 'Mã đơn "PTN-2612-2" không hợp lệ — cấp mã mới' }]);
  });
  it('2 dòng một đơn ghi mã khác nhau → lấy mã dòng đầu, cảnh báo dòng sau', () => {
    const a = run('12/11/2026,6h,Lan,H2,2404,Cánh gà,1,25,25,PTN-261211-0002', '12/11/2026,6h,Lan,H2,2404,Xôi,1,15,15,PTN-261211-0003');
    expect(a.orders[0].code).toBe('PTN-261211-0002');
    expect(a.warnings).toEqual([{ file: 'orders', row: 3, message: 'Mã đơn "PTN-261211-0003" khác mã của đơn (PTN-261211-0002) — dùng PTN-261211-0002' }]);
  });
  it('có cột mà đơn để trống → cảnh báo', () => {
    const a = run('12/11/2026,6h,Lan,H2,2404,Cánh gà,1,25,25,');
    expect(a.orders[0].code).toBeNull();
    expect(a.warnings).toEqual([{ file: 'orders', row: 2, message: 'Thiếu mã đơn — cấp mã mới nếu đơn chưa có mã' }]);
  });
});

describe('sửa lỗi nhập', () => {
  it('#6: SL không hợp lệ và không có điều chỉnh → bỏ dòng, không tạo đơn 0đ', () => {
    const a = analyze({ orders: ['Ngày,Khách,Món,SL,Đơn giá,± Điều chỉnh', '20/11/2026,Lan,Cánh gà,,25,', '20/11/2026,Mai,Cánh gà,abc,25,10'].join('\n') });
    expect(a.orders.map((o) => [o.name, o.items.length, o.adjustment])).toEqual([['Mai', 0, 10000]]);
    expect(a.ledgerRows).toBe(1);
    expect(a.warnings.map((w) => [w.row, w.message])).toEqual([
      [2, '"Cánh gà": số lượng "" không hợp lệ — bỏ qua dòng'],
      [3, '"Cánh gà": số lượng "abc" không hợp lệ — bỏ dòng món, giữ điều chỉnh 10000đ'],
    ]);
  });
  it('#8: "Kiểu ngày" áp cả cho BẢNG GIÁ', () => {
    const prices = 'Tên món,Giá bán,Áp dụng từ ngày\nCánh gà,25000,01/10/2026';
    expect(analyze({ prices }).products[0].effectiveFrom).toBe('2026-01-10'); // tự nhận: không phân biệt được → m/d
    const a = analyze({ prices, dateFormat: 'dmy' });
    expect(a.dateFormat.prices).toBe('dmy');
    expect(a.products[0].effectiveFrom).toBe('2026-10-01');
  });
});
