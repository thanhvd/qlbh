// Kiểu dữ liệu response của API, dùng chung cho apps/api và apps/web.
// Các trường lãi (profit, unitProfit, profitPct) bị API xoá với người không phải admin.
import type { DebtColor, DebtStatus, DeliveryStatus } from './debt';
import type { DispatchSettings, DispatchSnapshotStop, DispatchStop, DispatchTrip, ShipperSummary } from './dispatch';
import type { PriceTier } from './money';

export type Role = 'admin' | 'entry' | 'shipper';
export const ROLES: Role[] = ['admin', 'entry', 'shipper'];

export interface MeView {
  id: number;
  name: string;
  phone: string;
  roles: Role[];
  shipperId: number | null;
}

export interface ProductView {
  id: number;
  name: string;
  group: string;
  unit: string;
  allowDecimal: boolean;
  active: boolean;
  note: string | null;
  sortOrder: number;
  /** Đơn vị phụ (vd "lạng") và hệ số ra đơn vị chính (0.1); null khi không có. */
  subUnit: string | null;
  subUnitFactor: number | null;
  /** Hạn dùng mặc định (ngày) để tự điền HSD khi nhập/nấu; null = không hết hạn. */
  shelfLifeDays: number | null;
  price: number | null;
  profit?: number | null;
  profitPct?: number | null;
  wholesalePrice: number | null;
  wholesaleProfit?: number | null;
  /** Có công thức chưa (chỉ trong danh sách `GET /products`). */
  hasRecipe?: boolean;
}

export interface PriceView {
  id: number;
  tier: PriceTier;
  effectiveFrom: string;
  price: number;
  profit?: number;
  createdAt: string;
}

export interface ProductDetail extends ProductView {
  prices: PriceView[];
}

/** Nhập giá hàng loạt (`POST /products/prices/bulk`, `/bulk/impact`): một ngày áp dụng, một mức giá, nhiều món. */
export interface BulkPriceInput {
  tier?: PriceTier;
  effectiveFrom: string;
  repriceOrders?: boolean;
  items: { productId: number; price: number; profit?: number; cost?: number }[];
}

export type CustomerType = 'resident' | 'company' | 'shop' | 'other';
export const CUSTOMER_TYPES: Record<CustomerType, string> = { resident: 'Cư dân', company: 'Công ty', shop: 'Shop', other: 'Ngoài' };

export interface CustomerView {
  id: number;
  name: string;
  aliases: string[];
  phone: string | null;
  type: CustomerType;
  locationCode: string | null;
  room: string | null;
  /** Địa chỉ phụ; địa chỉ mặc định là locationCode/room. */
  addresses: { id: number; locationCode: string; room: string | null }[];
  priceTier: PriceTier;
  defaultSlot: number | null;
  pickup: boolean;
  note: string | null;
  archived: boolean;
}

export interface LocationView {
  code: string;
  name: string;
  minutes: number;
  far: boolean;
  sortOrder: number;
}

export interface SlotView {
  minutes: number;
  evening: boolean;
  active: boolean;
}

export interface ShipperView {
  id: number;
  userId: number | null;
  name: string;
  priority: number;
  acceptBefore: number | null;
  acceptFrom: number | null;
  active: boolean;
  color: string;
  /** Nhãn viết tắt in bill; null = chữ cái đầu tên (`shortLabelOf`). */
  shortLabel: string | null;
  offToday?: boolean;
}

export interface UserView {
  id: number;
  name: string;
  phone: string;
  roles: Role[];
  active: boolean;
}

export interface OrderItemView {
  id: number;
  productId: number;
  productName: string;
  unit: string;
  qty: number;
  unitPrice: number;
  unitProfit?: number;
  amount: number;
  profit?: number;
}

export interface OrderView {
  id: number;
  /** Mã đơn PTN-YYMMDD-NNNN, cấp khi tạo, không đổi. */
  code: string;
  date: string;
  slotMinutes: number | null;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  locationCode: string | null;
  room: string | null;
  note: string | null;
  adjustment: number;
  adjustmentReason: string | null;
  total: number;
  profit?: number;
  deliveryStatus: DeliveryStatus;
  paid: boolean;
  paidAt: string | null;
  paymentMethod: 'cash' | 'transfer' | null;
  paidVia: 'delivery' | 'debt' | null;
  reminderCount: number;
  lastRemindedAt: string | null;
  debtNote: string | null;
  pickup: boolean;
  version: number;
  items: OrderItemView[];
  dispatchLabel: string | null;
  shipperId: number | null;
  eta: number | null;
  debtStatus: DebtStatus;
  debtColor: DebtColor;
  daysOwed: number;
  locked: boolean; // ngày đã chốt sổ
}

export interface DaySummary {
  date: string;
  orders: number;
  revenue: number;
  profit?: number;
  notDelivered: number;
  unpaidAmount: number;
  closed: boolean;
}

export interface DispatchStopView extends DispatchStop {
  autoShipperId: number | null;
  autoLabel: string | null; // nhãn do thuật toán gán lần xếp tự động
  pinnedSeq: number | null;
}

export interface DispatchPlanView {
  date: string;
  version: number;
  status: 'draft' | 'final';
  settings: DispatchSettings;
  trips: DispatchTrip[];
  summary: ShipperSummary[];
  stops: DispatchStopView[];
  matchRate: number | null; // tỉ lệ đơn giữ nguyên kết quả tự động
}

/** Bản chụp phương án: mỗi lần tăng phiên bản (`auto` = Xếp lại, `manual` = kéo-thả) và mỗi lần Chốt & gửi (`final`). */
export interface DispatchSnapshotView {
  id: number;
  date: string;
  version: number;
  kind: 'auto' | 'manual' | 'final';
  at: string;
  userId: number | null;
  stops: DispatchSnapshotStop[];
}

export interface PrepView {
  date: string;
  slots: (number | null)[];
  mergeWindow: number;
  products: {
    productId: number;
    name: string;
    unit: string;
    qty: number;
    orders: number;
    revenue: number;
    bySlot: Record<string, number>; // key: phút hoặc "none"
    checked: boolean;
    /** Tồn dùng được cho ngày này; null = món chưa theo dõi kho. */
    stock: number | null;
    /** max(0, qty − stock). */
    toMake: number;
  }[];
  summary: {
    orders: number;
    revenue: number;
    profit?: number;
    byLocation: Record<string, number>;
    unslotted: number;
  };
}

export interface DebtSummary {
  totalOwing: number;
  orders: number;
  customers: number;
  reminded: number;
  reminded3: number;
}

export interface ReportRow {
  key: string;
  label: string;
  orders: number;
  revenue: number;
  profit?: number;
  profitPct?: number | null;
  qty?: number;
  share?: number;
  extra?: Record<string, string | number | null>;
}

export interface ReportView {
  from: string;
  to: string;
  kpi: Record<'revenue' | 'profit' | 'profitPct' | 'orders' | 'avgOrder' | 'days' | 'unpaid', number>;
  prevKpi: Record<'revenue' | 'profit' | 'profitPct' | 'orders' | 'avgOrder' | 'days' | 'unpaid', number>;
  paidByMethod: { cash: number; transfer: number; unknown: number };
  byDay: ReportRow[];
  byProduct: ReportRow[];
  byCustomer: ReportRow[];
  byLocation: ReportRow[];
  bySlot: ReportRow[];
  byShipper: ReportRow[];
  debtsByCustomer: {
    customerId: number;
    name: string;
    orders: number;
    owing: number;
    since: string;
    maxReminders: number;
    age: Record<'0-3' | '4-7' | '>7', number>;
  }[];
}

/** Nguyên liệu trong danh sách (`GET /ingredients?date=`). `unitCost` chỉ admin nhận (bị ẩn với người khác). */
export interface IngredientView {
  id: number;
  name: string;
  unit: string;
  kind: 'raw' | 'semi';
  note: string | null;
  /** Bán thành phẩm: đã có công thức chưa. Nguyên liệu thô luôn false. */
  hasRecipe: boolean;
  /** Hạn dùng mặc định (ngày); null = không hết hạn. */
  shelfLifeDays: number | null;
  unitCost?: number | null;
}

export interface IngredientDetail extends IngredientView {
  prices: { id: number; effectiveFrom: string; unitCost?: number; createdAt: string }[];
  /** Tên món / bán thành phẩm có công thức dùng nguyên liệu này. */
  usedIn: string[];
}

/** Công thức của món hoặc bán thành phẩm (`GET /products/:id/recipe`, `/ingredients/:id/recipe`); null nếu chưa có. */
export interface RecipeView {
  yieldQty: number;
  prepNote: string | null;
  processNote: string | null;
  cookNote: string | null;
  lines: { ingredientId: number; name: string; unit: string; kind: 'raw' | 'semi'; qty: number; unitCost?: number | null; lineCost?: number | null }[];
  unitCost?: number | null;
  missingCost?: string[];
}

export interface RecipeInput {
  yieldQty: number;
  prepNote?: string | null;
  processNote?: string | null;
  cookNote?: string | null;
  lines: { ingredientId: number; qty: number }[];
}

/** Danh sách đi chợ (`GET /prep/:date/shopping`). Tiền chỉ admin nhận. */
export interface ShoppingView {
  date: string;
  raw: { ingredientId: number; name: string; unit: string; qty: number; lineCost?: number | null }[];
  semi: { ingredientId: number; name: string; unit: string; qty: number }[];
  noRecipe: { key: string; name: string; unit: string; qty: number }[];
  totalCost?: number | null;
  missingCost?: string[];
}

// ---------- Kho ----------

export type StockKind = 'in' | 'produce' | 'discard' | 'count';
export type StockReason = 'expired' | 'damaged' | 'other';
export type StockItemKind = 'product' | 'raw' | 'semi';

/** Một mặt hàng đang theo dõi kho (`GET /stock?date=`), trạng thái cuối ngày. */
export interface StockItemView {
  key: string; // product:<id> | ingredient:<id>
  kind: StockItemKind;
  name: string;
  unit: string;
  qty: number; // tổng số còn các lô − phần thiếu (có thể âm)
  deficit: number;
  expiredQty: number;
  expiringQty: number;
}

export interface StockLotView {
  id: number;
  kind: 'in' | 'produce';
  date: string;
  mfgDate: string;
  expDate: string | null;
  initialQty: number;
  remaining: number;
  status: 'expired' | 'expiring' | 'ok' | 'empty';
  unitCost?: number | null; // giá nhập, chỉ admin
}

export interface StockEntryView {
  id: number;
  kind: StockKind;
  date: string;
  qty: number;
  lotId: number | null;
  mfgDate: string | null;
  expDate: string | null;
  unitCost?: number | null;
  reason: StockReason | null;
  note: string | null;
  usages: { ingredientId: number; name: string; unit: string; qty: number }[];
  createdAt: string;
  /** Chỉ có ở response ghi kiểm kê: số đếm − số hệ thống tính. */
  diff?: number;
}

export interface StockItemDetail extends StockItemView {
  shelfLifeDays: number | null;
  lots: StockLotView[];
  entries: StockEntryView[];
  /** Nguyên liệu: các lần bị trừ khi nấu mặt hàng khác. */
  usedBy: { entryId: number; date: string; name: string; qty: number }[];
}

export interface StockAlertView {
  lotId: number;
  key: string;
  name: string;
  unit: string;
  expDate: string;
  remaining: number;
  status: 'expired' | 'expiring';
}

export interface StockUsageLine {
  ingredientId: number;
  name: string;
  unit: string;
  qty: number;
}

export interface StockEntryInput {
  kind: StockKind;
  date?: string;
  key?: string;
  lotId?: number;
  qty?: number;
  all?: boolean;
  mfgDate?: string;
  expDate?: string | null;
  unitCost?: number | null;
  reason?: StockReason;
  note?: string | null;
  usages?: { ingredientId: number; qty: number }[];
}
