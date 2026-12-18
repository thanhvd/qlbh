// Chuỗi VietQR (EMVCo/NAPAS) tạo ngay trong app, không gọi dịch vụ ngoài. Vẽ ma trận QR ở apps/api/src/bill/bill.pdf.ts.
import { unaccent } from './text';

/** Tài khoản nhận chuyển khoản (Setting khoá `bank`). */
export interface BankAccount {
  bin: string; // mã BIN NAPAS 6 số, TPBank = 970423
  bankName: string; // tên in trên bill, "TPBank"
  accountNo: string;
  accountName: string;
}

const tlv = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), 4 chữ số hex hoa. */
export function crc16ccitt(s: string): string {
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(s)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** QR động khi có amount > 0 (tag 54 + 62.08), ngược lại QR tĩnh để khách tự nhập số tiền. */
export function vietQrPayload({ bin, accountNo, amount, content }: { bin: string; accountNo: string; amount?: number; content?: string }): string {
  const dynamic = !!amount && amount > 0;
  const body =
    tlv('00', '01') +
    tlv('01', dynamic ? '12' : '11') +
    tlv('38', tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', accountNo)) + tlv('02', 'QRIBFTTA')) +
    tlv('53', '704') +
    (dynamic ? tlv('54', String(Math.round(amount))) : '') +
    tlv('58', 'VN') +
    (dynamic && content ? tlv('62', tlv('08', content)) : '') +
    '6304';
  return body + crc16ccitt(body);
}

const clean = (s?: string | null) =>
  unaccent(s ?? '')
    .replace(/[^A-Za-z0-9 -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Nội dung CK: "<mã đơn> <tên khách> <phòng> <tòa>", không dấu, ≤ 50 ký tự; dài thì cắt tên khách. */
export function transferContent(o: { code: string; customerName: string; room?: string | null; locationCode?: string | null }): string {
  const room = clean(o.room);
  const loc = clean(o.locationCode);
  const place = room && loc && room !== loc ? `${room} ${loc}` : loc || room;
  const code = clean(o.code);
  const join = (name: string) => [code, name, place].filter(Boolean).join(' ');
  let name = clean(o.customerName);
  const over = join(name).length - 50;
  if (over > 0) name = name.slice(0, Math.max(0, name.length - over)).trim();
  return join(name).slice(0, 50).trim();
}
