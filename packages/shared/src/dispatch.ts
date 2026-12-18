/** Tham số xếp ship (sheet XẾP SHIP B7:B13). */
export interface DispatchSettings {
  mergeWindow: number; // gộp ca (phút)
  sameBuildingDiscount: number; // bớt cùng tòa
  minMinutes: number; // tối thiểu sau khi bớt
  returnHome: number; // quay về nhà cuối lượt
  defaultMinutes: number; // tòa chưa khai báo
  maxPerTrip: number; // trần 1 lượt (gồm quay về)
  maxConcurrent: number; // số người ship cùng lúc
}

export const DEFAULT_DISPATCH_SETTINGS: DispatchSettings = {
  mergeWindow: 15,
  sameBuildingDiscount: 5,
  minMinutes: 2,
  returnHome: 5,
  defaultMinutes: 20,
  maxPerTrip: 50,
  maxConcurrent: 2,
};

export interface DispatchLocation {
  code: string;
  minutes: number;
  far: boolean;
}

export interface DispatchShipper {
  id: number;
  name: string;
  priority: number; // nhỏ = ưu tiên trước
  acceptBefore: number | null; // nhận ca < giờ này (phút trong ngày)
  acceptFrom: number | null; // nhận ca ≥ giờ này
}

export interface DispatchOrder {
  id: number;
  slotMinutes: number | null;
  location: string | null;
  room: string | null;
}

/** Đơn sửa tay: giữ người ship (và vị trí nếu có) khi xếp lại. */
export interface DispatchPin {
  orderId: number;
  shipperId: number;
  seq?: number | null;
}

export interface DispatchStop {
  orderId: number;
  shipperId: number | null;
  trip: number; // lượt chung trong ngày, 0-based
  shipperTrip: number; // lượt thứ mấy của người ship, 1-based
  seq: number; // đơn thứ mấy trong lượt, 1-based
  minutes: number;
  cumulative: number;
  eta: number | null; // giờ dự kiến tới (phút trong ngày)
  returnAfter: boolean; // điểm cuối lượt, sau đó về nhà
  overCap: boolean; // ⚠ không ai vừa trần
  manual: boolean;
  label: string; // "Thành (1.2)"
}

export interface DispatchTrip {
  index: number;
  open: number | null; // ca mở lượt; null = lượt "chưa xếp ca"
  slots: (number | null)[];
  available: number[]; // shipper có mặt
  active: number[]; // tối đa maxConcurrent người đầu
}

export interface ShipperSummary {
  shipperId: number;
  trips: number;
  orders: number;
  totalMinutes: number; // gồm quay về
  longestTrip: number;
  warnings: string[];
}

export interface DispatchResult {
  trips: DispatchTrip[];
  stops: DispatchStop[];
  summary: ShipperSummary[];
}

const UNSLOTTED = 24 * 60;

/** Như công thức XẾP SHIP: so phòng theo số nguyên đầu tiên trong chuỗi ("28A06" → 28, "KidsViet" → 0); bằng nhau giữ thứ tự nhập. */
const roomKey = (room: string | null) => Number(/\d+/.exec(room ?? '')?.[0] ?? 0);

/** Giống công thức XẾP SHIP: người có giới hạn giờ không nhận đơn chưa có ca. */
export function shipperAccepts(s: Pick<DispatchShipper, 'acceptBefore' | 'acceptFrom'>, slot: number | null): boolean {
  if (s.acceptBefore == null && s.acceptFrom == null) return true;
  if (slot == null) return false;
  return (s.acceptBefore != null && slot < s.acceptBefore) || (s.acceptFrom != null && slot >= s.acceptFrom);
}

/** `orders` theo thứ tự nhập (id tăng dần) — các đơn trùng tòa, ca, số phòng giữ thứ tự này. */
export function dispatch(input: {
  orders: DispatchOrder[];
  locations: DispatchLocation[];
  shippers: DispatchShipper[];
  settings?: Partial<DispatchSettings>;
  pins?: DispatchPin[];
}): DispatchResult {
  const st = { ...DEFAULT_DISPATCH_SETTINGS, ...input.settings };
  const locMap = new Map(input.locations.map((l) => [l.code, l]));
  const loc = (code: string | null): DispatchLocation =>
    locMap.get(code ?? '') ?? { code: code ?? '?', minutes: st.defaultMinutes, far: true };
  const reduced = (m: number) => Math.max(m - st.sameBuildingDiscount, st.minMinutes);
  const shippers = [...input.shippers].sort((a, b) => a.priority - b.priority);
  const byId = new Map(shippers.map((s) => [s.id, s]));
  const pins = new Map((input.pins ?? []).map((p) => [p.orderId, p]));

  // 1–2. Chia lượt: ca cách ca mở lượt ≤ mergeWindow thì gộp; đơn chưa có ca là lượt cuối.
  const slots = [...new Set(input.orders.map((o) => o.slotMinutes).filter((s): s is number => s != null))].sort(
    (a, b) => a - b,
  );
  const trips: DispatchTrip[] = [];
  for (const slot of slots) {
    const cur = trips[trips.length - 1];
    if (cur && slot - (cur.open as number) <= st.mergeWindow) cur.slots.push(slot);
    else trips.push({ index: trips.length, open: slot, slots: [slot], available: [], active: [] });
  }
  if (input.orders.some((o) => o.slotMinutes == null)) {
    trips.push({ index: trips.length, open: null, slots: [null], available: [], active: [] });
  }
  const tripOf = (o: DispatchOrder) => trips.find((t) => t.slots.includes(o.slotMinutes))!;

  const assigned = new Map<number, { shipperId: number | null; overCap: boolean; manual: boolean }>();

  for (const trip of trips) {
    // 3. Người có mặt (để hiển thị theo ca mở lượt); khi gán thì xét theo ca của từng đơn như công thức gốc.
    trip.available = shippers.filter((s) => shipperAccepts(s, trip.open)).map((s) => s.id);
    trip.active = trip.available.slice(0, st.maxConcurrent);
    const tripOrders = input.orders.filter((o) => tripOf(o) === trip);

    // 4. Chi phí nhóm theo tòa.
    const count = new Map<string, number>();
    for (const o of tripOrders) count.set(loc(o.location).code, (count.get(loc(o.location).code) ?? 0) + 1);
    const groupCost = (o: DispatchOrder) => {
      const l = loc(o.location);
      return l.minutes + ((count.get(l.code) ?? 1) - 1) * reduced(l.minutes);
    };

    const load = new Map<number, number>();
    const buildings = new Map<number, Set<string>>();
    const take = (sid: number, code: string, mins: number) => {
      load.set(sid, (load.get(sid) ?? 0) + mins);
      if (!buildings.has(sid)) buildings.set(sid, new Set());
      buildings.get(sid)!.add(code);
    };
    const has = (sid: number, code: string) => buildings.get(sid)?.has(code) ?? false;
    const cost = (sid: number, l: DispatchLocation) => (has(sid, l.code) ? reduced(l.minutes) : l.minutes);
    const fits = (sid: number, mins: number) => (load.get(sid) ?? 0) + mins + st.returnHome <= st.maxPerTrip;

    // Đơn sửa tay được giữ nguyên người ship và tính vào tải trước.
    for (const o of tripOrders) {
      const p = pins.get(o.id);
      if (!p) continue;
      take(p.shipperId, loc(o.location).code, cost(p.shipperId, loc(o.location)));
      assigned.set(o.id, { shipperId: p.shipperId, overCap: false, manual: true });
    }

    // 5. Thứ tự xét: Xa trước Gần; nhóm tốn nhiều phút trước; rồi ca, rồi phòng.
    const queue = tripOrders
      .filter((o) => !pins.has(o.id))
      .sort((a, b) => {
        const la = loc(a.location);
        const lb = loc(b.location);
        return (
          Number(lb.far) - Number(la.far) ||
          groupCost(b) - groupCost(a) ||
          la.code.localeCompare(lb.code) ||
          (a.slotMinutes ?? UNSLOTTED) - (b.slotMinutes ?? UNSLOTTED) ||
          roomKey(a.room) - roomKey(b.room)
        );
      });

    // 6. Gán từng đơn.
    for (const o of queue) {
      const l = loc(o.location);
      const available = shippers.filter((s) => shipperAccepts(s, o.slotMinutes)).map((s) => s.id);
      const active = available.slice(0, st.maxConcurrent);
      let chosen: number | undefined = active.find((sid) => has(sid, l.code) && fits(sid, reduced(l.minutes)));
      if (chosen == null) {
        const ok = active.filter((sid) => fits(sid, l.minutes));
        chosen = l.far
          ? ok[0]
          : ok.reduce<number | undefined>(
              (best, sid) => (best == null || (load.get(sid) ?? 0) < (load.get(best) ?? 0) ? sid : best),
              undefined,
            );
      }
      let overCap = false;
      if (chosen == null) {
        overCap = true;
        // Không ai vừa trần: người có mặt có (tải + phút) nhỏ nhất; không ai có mặt: người ưu tiên số 1.
        chosen = available.length
          ? available.reduce((best, sid) => ((load.get(sid) ?? 0) + cost(sid, l) < (load.get(best) ?? 0) + cost(best, l) ? sid : best))
          : shippers[0]?.id;
      }
      if (chosen != null) take(chosen, l.code, cost(chosen, l));
      assigned.set(o.id, { shipperId: chosen ?? null, overCap, manual: false });
    }
  }

  // 7–8. Sắp thứ tự giao, đánh số, tính phút.
  const stops: DispatchStop[] = [];
  const tripCountByShipper = new Map<number, number>();
  const tripEnds = new Map<number, { trip: number; open: number | null; total: number }[]>();
  for (const trip of trips) {
    const groups = new Map<number | null, DispatchOrder[]>();
    for (const o of input.orders.filter((x) => tripOf(x) === trip)) {
      const sid = assigned.get(o.id)!.shipperId;
      if (!groups.has(sid)) groups.set(sid, []);
      groups.get(sid)!.push(o);
    }
    const sids = [...groups.keys()].sort(
      (a, b) => (byId.get(a ?? -1)?.priority ?? Infinity) - (byId.get(b ?? -1)?.priority ?? Infinity),
    );
    for (const sid of sids) {
      let list = groups.get(sid)!.sort((a, b) => {
        const la = loc(a.location);
        const lb = loc(b.location);
        return (
          la.minutes - lb.minutes ||
          la.code.localeCompare(lb.code) ||
          (a.slotMinutes ?? UNSLOTTED) - (b.slotMinutes ?? UNSLOTTED) ||
          roomKey(a.room) - roomKey(b.room)
        );
      });
      // Vị trí sửa tay.
      const fixed = list.filter((o) => pins.get(o.id)?.seq != null).sort((a, b) => pins.get(a.id)!.seq! - pins.get(b.id)!.seq!);
      if (fixed.length) {
        list = list.filter((o) => !fixed.includes(o));
        for (const o of fixed) list.splice(Math.min(pins.get(o.id)!.seq! - 1, list.length), 0, o);
      }

      const shipperTrip = sid == null ? 0 : (tripCountByShipper.get(sid) ?? 0) + 1;
      if (sid != null) tripCountByShipper.set(sid, shipperTrip);
      const name = sid == null ? 'Chưa có người' : byId.get(sid)?.name ?? `#${sid}`;
      let cum = 0;
      let prev: string | null = null;
      list.forEach((o, i) => {
        const l = loc(o.location);
        const minutes = prev === l.code ? reduced(l.minutes) : l.minutes;
        cum += minutes;
        prev = l.code;
        const a = assigned.get(o.id)!;
        stops.push({
          orderId: o.id,
          shipperId: sid,
          trip: trip.index,
          shipperTrip,
          seq: i + 1,
          minutes,
          cumulative: cum,
          eta: trip.open == null ? null : trip.open + cum,
          returnAfter: i === list.length - 1,
          overCap: a.overCap,
          manual: a.manual,
          label: `${name} (${shipperTrip}.${i + 1})`,
        });
      });
      if (sid != null) {
        if (!tripEnds.has(sid)) tripEnds.set(sid, []);
        tripEnds.get(sid)!.push({ trip: trip.index, open: trip.open, total: cum + st.returnHome });
      }
    }
  }

  const summary: ShipperSummary[] = shippers
    .filter((s) => tripEnds.has(s.id))
    .map((s) => {
      const ends = tripEnds.get(s.id)!;
      const warnings: string[] = [];
      ends.forEach((e, i) => {
        if (e.total > st.maxPerTrip) warnings.push(`Lượt ${i + 1} dài ${e.total} phút, vượt trần ${st.maxPerTrip}`);
        const next = ends[i + 1];
        if (e.open != null && next?.open != null && e.open + e.total > next.open) {
          warnings.push(`Lượt ${i + 1} dự kiến về trễ ${e.open + e.total - next.open} phút so với lượt ${i + 2}`);
        }
      });
      return {
        shipperId: s.id,
        trips: ends.length,
        orders: stops.filter((x) => x.shipperId === s.id).length,
        totalMinutes: ends.reduce((sum, e) => sum + e.total, 0),
        longestTrip: Math.max(...ends.map((e) => e.total)),
        warnings,
      };
    });

  return { trips, stops, summary };
}

/** Một điểm giao trong bản chụp phương án (lịch sử phiên bản). */
export interface DispatchSnapshotStop {
  orderId: number;
  shipperId: number | null;
  label: string;
  autoShipperId: number | null;
  autoLabel: string | null;
  manual: boolean;
}

export interface MatchStatsRow {
  date: string;
  stops: number; // điểm giao có kết quả tự động
  sameShipper: number;
  sameLabel: number;
}

/**
 * Tỉ lệ trùng kết quả tự động / kết quả lúc chốt: mỗi ngày lấy bản `final` cuối cùng trong `snapshots`
 * (truyền theo thứ tự ghi, cũ trước); chỉ đếm điểm giao có `autoShipperId`.
 */
export function matchStats(
  snapshots: { date: string; kind: string; stops: DispatchSnapshotStop[] }[],
): { days: MatchStatsRow[]; total: Omit<MatchStatsRow, 'date'> } {
  const last = new Map<string, DispatchSnapshotStop[]>();
  for (const s of snapshots) if (s.kind === 'final') last.set(s.date, s.stops);
  const days = [...last]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, stops]) => {
      const auto = stops.filter((s) => s.autoShipperId != null);
      return {
        date,
        stops: auto.length,
        sameShipper: auto.filter((s) => s.shipperId === s.autoShipperId).length,
        sameLabel: auto.filter((s) => s.label === s.autoLabel).length,
      };
    });
  const sum = (k: 'stops' | 'sameShipper' | 'sameLabel') => days.reduce((n, d) => n + d[k], 0);
  return { days, total: { stops: sum('stops'), sameShipper: sum('sameShipper'), sameLabel: sum('sameLabel') } };
}
