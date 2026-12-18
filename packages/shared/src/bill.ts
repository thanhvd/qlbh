// Nội dung bill giao hàng (hàm thuần). Phần vẽ PDF ở apps/api/src/bill/bill.pdf.ts chỉ đặt chữ vào ô.
import { formatVnd } from './money';
import { compareRoom } from './text';
import { slotLabel } from './time';

export interface BillOrder {
  id: number;
  code: string;
  slotMinutes: number | null;
  customerName: string;
  locationCode: string | null;
  room: string | null;
  note: string | null;
  total: number;
  pickup: boolean;
  items: { name: string; qty: number }[];
}

export interface BillStop {
  orderId: number;
  shipperId: number | null;
  shipperTrip: number;
  seq: number;
}

export interface BillShipper {
  id: number;
  name: string;
  priority: number;
  shortLabel?: string | null;
}

/** Các trường in trên bill (không có trạng thái giao/thu). */
export interface BillData {
  orderId: number;
  code: string;
  slotText: string; // "Ca 6h15" | "Chưa xếp ca"
  shipLabel: string; // "T1.1" | "Tự lấy" | "" (chưa xếp ship)
  items: string[]; // "Bánh đúc ×2"
  customer: string;
  place: string; // "2601 – H2" | "SA01"
  total: string; // "50.000đ"
  note: string;
}

/** Nhãn viết tắt in bill: nhãn khai báo, trống thì chữ cái đầu tên viết hoa. */
export const shortLabelOf = (s: { name: string; shortLabel?: string | null }) =>
  s.shortLabel?.trim() || s.name.normalize('NFC').trim().charAt(0).toLocaleUpperCase('vi');

/** Bill theo thứ tự in: người ship (ưu tiên) → lượt riêng → đơn thứ; chưa xếp ship theo ca/tòa/phòng; "Tự lấy" cuối. */
export function buildBills({ orders, stops = [], shippers }: { orders: BillOrder[]; stops?: BillStop[]; shippers: BillShipper[] }): BillData[] {
  const stopOf = new Map(stops.map((s) => [s.orderId, s]));
  const byId = new Map(shippers.map((s) => [s.id, s]));
  const rank = (id: number | null) => byId.get(id ?? -1)?.priority ?? Infinity;
  const group = (o: BillOrder) => (o.pickup ? 2 : stopOf.has(o.id) ? 0 : 1);
  const sorted = [...orders].sort((a, b) => {
    const g = group(a) - group(b);
    if (g) return g;
    const [sa, sb] = [stopOf.get(a.id), stopOf.get(b.id)];
    if (sa && sb && group(a) === 0) return rank(sa.shipperId) - rank(sb.shipperId) || (sa.shipperId ?? 0) - (sb.shipperId ?? 0) || sa.shipperTrip - sb.shipperTrip || sa.seq - sb.seq;
    return (a.slotMinutes ?? 9999) - (b.slotMinutes ?? 9999) || (a.locationCode ?? '').localeCompare(b.locationCode ?? '') || compareRoom(a.room, b.room);
  });
  return sorted.map((o) => {
    const st = stopOf.get(o.id);
    const sh = st && byId.get(st.shipperId ?? -1);
    const loc = o.locationCode?.trim() ?? '';
    const room = o.room?.trim() ?? '';
    return {
      orderId: o.id,
      code: o.code,
      slotText: o.slotMinutes == null ? 'Chưa xếp ca' : `Ca ${slotLabel(o.slotMinutes)}`,
      shipLabel: o.pickup ? 'Tự lấy' : st && sh ? `${shortLabelOf(sh)}${st.shipperTrip}.${st.seq}` : '',
      items: o.items.map((i) => `${i.name} ×${String(i.qty).replace('.', ',')}`),
      customer: o.customerName,
      place: room && loc && room !== loc ? `${room} – ${loc}` : loc || room,
      total: formatVnd(o.total),
      note: o.note ?? '',
    };
  });
}
