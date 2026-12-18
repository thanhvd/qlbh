import { describe, expect, it } from 'vitest';
import { crc16ccitt, transferContent, vietQrPayload } from './index';

const acc = { bin: '970423', accountNo: '00120987001' };

describe('VietQR', () => {
  it('CRC-16/CCITT-FALSE: "123456789" → 29B1', () => expect(crc16ccitt('123456789')).toBe('29B1'));
  it('QR động khớp chuỗi mẫu spec', () =>
    expect(vietQrPayload({ ...acc, amount: 50000, content: 'PTN-261211-0002 Hoai Tran 2601 H2' })).toBe(
      '00020101021238550010A000000727012500069704230111001209870010208QRIBFTTA53037045405500005802VN62370833PTN-261211-0002 Hoai Tran 2601 H26304F93B',
    ));
  it('QR tĩnh khớp chuỗi mẫu spec; tổng ≤ 0 cũng ra QR tĩnh', () => {
    const s = '00020101021138550010A000000727012500069704230111001209870010208QRIBFTTA53037045802VN63042876';
    expect(vietQrPayload(acc)).toBe(s);
    expect(vietQrPayload({ ...acc, amount: 0, content: 'x' })).toBe(s);
  });
  it('nội dung CK', () => {
    expect(transferContent({ code: 'PTN-261211-0002', customerName: 'Hoài Trần', room: '2601', locationCode: 'H2' })).toBe('PTN-261211-0002 Hoai Tran 2601 H2');
    expect(transferContent({ code: 'PTN-261211-0004', customerName: 'Chị Đào (Ánh)', room: null, locationCode: 'SA01' })).toBe('PTN-261211-0004 Chi Dao Anh SA01');
    expect(transferContent({ code: 'PTN-261211-0004', customerName: 'Đào', room: 'SA01', locationCode: 'SA01' })).toBe('PTN-261211-0004 Dao SA01');
    const name45 = 'Nguyễn Thị Thuỷ Tiên Phương Anh Hoàng Lan Hảo';
    expect(name45).toHaveLength(45);
    const long = transferContent({ code: 'PTN-261211-0002', customerName: name45, room: '2601', locationCode: 'H2' });
    expect(long.length).toBeLessThanOrEqual(50);
    expect(long.startsWith('PTN-261211-0002 Nguyen')).toBe(true);
    expect(long.endsWith(' 2601 H2')).toBe(true);
  });
});
