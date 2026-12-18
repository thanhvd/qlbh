import { analyze, sheetDayTotals } from './parse';

// Header và dữ liệu thật của sheet "Đơn Phượng Tiểu Nhị" (đọc ngày 27/11/2026).
describe('analyze — định dạng sheet thật', () => {
  const orders = [
    'Ngày,Ca,Khách hàng,Tòa,Phòng,Món,SL,ĐVT,Đơn giá,Lãi/ĐVT,± Điều chỉnh (đ),Thành tiền,Lãi,Giờ giao / Ghi chú,Đã giao,Đã thu tiền,Thu nợ,Mã đơn',
    '09/11/2026,,Lại Thị Thanh Hoa,H31,1014,Giò lụa (theo kg),0.26,kg,"180,000 ₫","60,000 ₫",-800 ₫,"46,000 ₫","14,800 ₫",(điều chỉnh khớp sheet cũ),TRUE,FALSE,Còn nợ,PTN-261109-0004',
    '20/11/2026,6h15,Quang Hợp,H31,3312,Trứng ngải,1,quả,"15,000 ₫","8,000 ₫",,"15,000 ₫","8,000 ₫",6h10,TRUE,TRUE,,PTN-261120-0012',
    '20/11/2026,6h15,Quang Hợp,H31,3312,Trứng ngải,1,quả,"15,000 ₫","8,000 ₫",,"15,000 ₫","8,000 ₫",,TRUE,TRUE,,PTN-261120-0012',
    ',,,,,,,,,,,,,,FALSE,FALSE,,',
  ].join('\n');
  const prices = [
    'Tên món,Nhóm,ĐVT,Giá bán (đ),Lãi / ĐVT (đ),Giá vốn (đ),% Lãi,Áp dụng từ ngày,Ngừng bán,Ghi chú',
    'Cánh gà nướng,Đồ nướng,cái,"22,500 ₫","11,000 ₫","11,500 ₫",48.89%,19/11/2026,FALSE,Giá từ 19/11',
    'Cánh gà nướng,Đồ nướng,cái,"25,000 ₫","11,000 ₫","14,000 ₫",44.00%,01/10/2026,FALSE,Giá cũ',
    'Ngô nếp ngày 20/11,Khoai - Ngô - Trứng,bắp,"11,000 ₫","6,000 ₫","5,000 ₫",54.55%,01/10/2026,FALSE',
    ',,,,,,,,FALSE',
  ].join('\n');
  const debts = [
    'Khóa,Ngày,Khách hàng,Tòa,Phòng,Món,Số tiền,Trạng thái,Số ngày nợ,Số lần nhắc,Ngày nhắc gần nhất,Đã thu tiền,Ngày thu,Ghi chú',
    '2026-11-09|Lại Thị Thanh Hoa|H31|1014,09/11/2026,Lại Thị Thanh Hoa,H31,1014,Giò ×0.26,"46,000 ₫",Còn nợ,18,2,25/11/2026,FALSE,,hẹn tuần sau',
    ',,,,,,,,,,,FALSE,,',
  ].join('\n');
  const a = analyze({ prices, orders, debts, today: '2026-11-27' });

  it('Thành tiền đã gồm điều chỉnh → không cộng 2 lần', () => {
    const o = a.orders.find((x) => x.name === 'Lại Thị Thanh Hoa')!;
    expect(o.adjustment).toBe(-800);
    expect(o.items[0]).toMatchObject({ qty: 0.26, unitPrice: 180000, amount: 46800, profit: 15600 });
    expect(o.items[0].amount + o.adjustment).toBe(46000);
    expect(o.items[0].profit + o.adjustment).toBe(14800);
  });

  it('đối chiếu dùng tổng thô cột Thành tiền / Lãi của sheet', () => {
    expect(sheetDayTotals(a.orders).get('2026-11-09')).toEqual({ revenue: 46000, profit: 14800 });
  });

  it('đọc đúng ghi chú, ngày nhắc gần nhất; dòng chỉ có FALSE không cảnh báo', () => {
    expect(a.orders.find((x) => x.name === 'Quang Hợp')!.notes).toEqual(['6h10']);
    expect(a.debts[0]).toMatchObject({ reminderCount: 2, remindedAt: '2026-11-25', note: 'hẹn tuần sau' });
    expect(a.warnings).toEqual([]);
  });

  it('cột R "Mã đơn": các dòng của một đơn dùng chung mã', () => {
    expect(a.orders.map((o) => [o.name, o.code, o.items.length])).toEqual([
      ['Lại Thị Thanh Hoa', 'PTN-261109-0004', 1],
      ['Quang Hợp', 'PTN-261120-0012', 2],
    ]);
  });

  it('BẢNG GIÁ: cột có "(đ)", ngày áp dụng, giữ cả 2 mức giá cùng tên', () => {
    const canh = a.products.filter((p) => p.baseName === 'Cánh gà nướng').map((p) => [p.effectiveFrom, p.price]);
    expect(canh).toEqual([
      ['2026-11-19', 22500],
      ['2026-10-01', 25000],
    ]);
    // Ngày trong tên món thắng cột "Áp dụng từ ngày".
    expect(a.products.find((p) => p.sourceName === 'Ngô nếp ngày 20/11')).toMatchObject({
      baseName: 'Ngô nếp',
      effectiveFrom: '2026-11-20',
      price: 11000,
      profit: 6000,
    });
  });
});
