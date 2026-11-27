export type DeliveryStatus = 'pending' | 'delivered' | 'cancelled';
export type DebtStatus = 'paid' | 'owing' | 'notDelivered' | 'cancelled';
export type DebtColor = 'green' | 'pink' | 'red' | 'none' | 'grey';

export interface DebtInput {
  date: string; // ngày giao YYYY-MM-DD
  deliveryStatus: DeliveryStatus;
  paid: boolean;
  reminderCount: number;
}

/**
 * Đã thu nếu đã thu tiền; Còn nợ nếu chưa thu và (đã giao hoặc ngày giao đã qua); còn lại Chưa giao.
 * Đơn huỷ không tính nợ.
 */
export function debtStatus(o: DebtInput, today: string): DebtStatus {
  if (o.deliveryStatus === 'cancelled') return 'cancelled';
  if (o.paid) return 'paid';
  if (o.deliveryStatus === 'delivered' || o.date.slice(0, 10) < today) return 'owing';
  return 'notDelivered';
}

/** Màu theo quy ước sheet: xanh đã thu, hồng nhắc 1–2, đỏ đậm nhắc ≥ 3, không màu chưa nhắc, xám chưa giao. */
export function debtColor(o: DebtInput, today: string): DebtColor {
  const s = debtStatus(o, today);
  if (s === 'paid') return 'green';
  if (s === 'owing') return o.reminderCount >= 3 ? 'red' : o.reminderCount >= 1 ? 'pink' : 'none';
  return 'grey';
}

/** Nhóm tuổi nợ cho báo cáo công nợ. */
export function debtAgeBucket(days: number): '0-3' | '4-7' | '>7' {
  return days <= 3 ? '0-3' : days <= 7 ? '4-7' : '>7';
}
