import PrintIcon from '@mui/icons-material/Print';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { compareRoom, DispatchPlanView, formatVnd, OrderView, PrepView, ShoppingView, slotLabel } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, errMsg, isAdmin, useDay, useMe } from '../api';
import { DateBar, Empty, Stat, StatRow } from '../components';
import { useConfig } from '../data';
import { useToast } from '../toast';
import { itemsSummary } from './Orders';

/** Gộp các ca cách ca mở lượt ≤ mergeWindow (giống thuật toán xếp ship). */
function tripsOf(slots: (number | null)[], window: number) {
  const trips: { label: string; slots: (number | null)[] }[] = [];
  for (const s of slots) {
    const cur = trips[trips.length - 1];
    if (s != null && cur && cur.slots[0] != null && s - (cur.slots[0] as number) <= window) {
      cur.slots.push(s);
      cur.label = `${slotLabel(cur.slots[0])}–${slotLabel(s)}`;
    } else trips.push({ label: slotLabel(s), slots: [s] });
  }
  return trips;
}

const qtyText = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

/** Đi chợ: nguyên liệu thô cần mua, bán thành phẩm cần làm, món chưa có công thức; tiền chỉ admin. */
function ShoppingSection({ day, admin }: { day: string; admin: boolean }) {
  const { data: s } = useQuery({ queryKey: ['prep', day, 'shopping'], queryFn: () => api<ShoppingView>(`/prep/${day}/shopping`) });
  if (!s || (!s.raw.length && !s.semi.length && !s.noRecipe.length)) return null;
  const group = (title: string, rows: { key: string | number; name: string; unit: string; qty: number; cost?: number | null }[], money = false) =>
    rows.length > 0 && (
      <Box sx={{ mb: 2, breakInside: 'avoid' }}>
        <Typography variant="subtitle2" color="text.secondary">
          {title}
        </Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell>{r.name}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <b>{qtyText(r.qty)}</b> {r.unit}
                  </TableCell>
                  {money && <TableCell align="right">{r.cost == null ? '—' : formatVnd(r.cost)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    );
  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="h6">② Đi chợ</Typography>
      {group(
        'Nguyên liệu cần mua',
        s.raw.map((r) => ({ key: r.ingredientId, name: r.name, unit: r.unit, qty: r.qty, cost: r.lineCost })),
        admin,
      )}
      {admin && s.raw.length > 0 && (
        <Typography variant="body2" sx={{ mt: -1, mb: 2 }} color={s.totalCost == null ? 'warning.main' : undefined}>
          Tổng tiền dự kiến: {s.totalCost != null ? <b>{formatVnd(s.totalCost)}</b> : `Chưa tính được, thiếu giá: ${s.missingCost?.join(', ')}`}
        </Typography>
      )}
      {group('Bán thành phẩm cần làm', s.semi.map((r) => ({ key: r.ingredientId, ...r })))}
      {group('Chưa có công thức', s.noRecipe)}
    </Box>
  );
}

export function PrepPage() {
  const [day, setDay] = useDay();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [byTrip, setByTrip] = useState(false);
  const { data: prep } = useQuery({ queryKey: ['prep', day], queryFn: () => api<PrepView>(`/prep/${day}`) });
  const { data: orders = [] } = useQuery({ queryKey: ['orders', day], queryFn: () => api<OrderView[]>(`/orders?date=${day}`) });
  const { data: plan } = useQuery({ queryKey: ['dispatch', day], queryFn: () => api<DispatchPlanView | null>(`/dispatch/${day}`) });
  const { data: config } = useConfig();
  const toast = useToast();

  const cols = useMemo(() => {
    if (!prep) return [];
    if (!byTrip) return prep.slots.map((s) => ({ label: slotLabel(s), keys: [s == null ? 'none' : String(s)] }));
    return tripsOf(prep.slots, prep.mergeWindow).map((t) => ({ label: t.label, keys: t.slots.map((s) => (s == null ? 'none' : String(s))) }));
  }, [prep, byTrip]);

  const active = orders.filter((o) => o.deliveryStatus !== 'cancelled');
  const stopOf = new Map(plan?.stops.map((s) => [s.orderId, s]) ?? []);
  const shipperName = (id: number | null) => config?.shippers.find((s) => s.id === id)?.name ?? 'Chưa xếp';
  /** Lượt ship → người ship (theo ưu tiên, kèm lượt riêng) → thứ tự giao; rồi "Chưa xếp ship", "Tự lấy". */
  const delivery = useMemo(() => {
    const rank = (id: number | null) => config?.shippers.find((s) => s.id === id)?.priority ?? Infinity;
    const byPlace = (a: OrderView, b: OrderView) =>
      (a.slotMinutes ?? 9999) - (b.slotMinutes ?? 9999) || (a.locationCode ?? '').localeCompare(b.locationCode ?? '') || compareRoom(a.room, b.room);
    const planned = active.filter((o) => !o.pickup && stopOf.has(o.id));
    const trips = [...new Set(planned.map((o) => stopOf.get(o.id)!.trip))].sort((a, b) => a - b);
    const sections = trips.map((trip) => {
      const list = planned
        .filter((o) => stopOf.get(o.id)!.trip === trip)
        .sort((a, b) => {
          const [sa, sb] = [stopOf.get(a.id)!, stopOf.get(b.id)!];
          return rank(sa.shipperId) - rank(sb.shipperId) || (sa.shipperId ?? 0) - (sb.shipperId ?? 0) || sa.shipperTrip - sb.shipperTrip || sa.seq - sb.seq;
        });
      const groups = new Map<string, OrderView[]>();
      for (const o of list) {
        const s = stopOf.get(o.id)!;
        const key = `${shipperName(s.shipperId)} · lượt ${s.shipperTrip}`;
        groups.set(key, [...(groups.get(key) ?? []), o]);
      }
      const slots = plan?.trips[trip]?.slots ?? [];
      const when = slots.length ? ` · ${slotLabel(slots[0])}${slots.length > 1 ? `–${slotLabel(slots[slots.length - 1])}` : ''}` : '';
      return { title: `Lượt ${trip + 1}${when}`, groups: [...groups.entries()] };
    });
    for (const [title, list] of [
      ['Chưa xếp ship', active.filter((o) => !o.pickup && !stopOf.has(o.id))],
      ['Tự lấy', active.filter((o) => o.pickup)],
    ] as const)
      if (list.length) sections.push({ title, groups: [[title, [...list].sort(byPlace)]] });
    return sections;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, plan, config]);

  /** Mở PDF bill ở tab mới; lỗi (400…) thì báo trên trang. */
  const printBills = async (changed: boolean) => {
    const tab = window.open('', '_blank');
    try {
      const res = await fetch(`/api/prep/${day}/bills.pdf${changed ? '?only=changed' : ''}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? res.statusText);
      const url = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = url;
      else window.open(url, '_blank');
    } catch (e) {
      tab?.close();
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  const check = async (productId: number, checked: boolean) => {
    await api(`/prep/${day}/check`, { body: { productId, checked } });
    qc.invalidateQueries({ queryKey: ['prep', day] });
  };

  return (
    <Box>
      <Box className="no-print">
        <DateBar
          day={day}
          onChange={setDay}
          right={
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button startIcon={<PrintIcon />} onClick={() => window.print()}>
                In A4
              </Button>
              <Button startIcon={<PrintIcon />} variant="outlined" onClick={() => printBills(false)} disabled={!active.length}>
                In bill
              </Button>
              <Button startIcon={<PrintIcon />} variant="outlined" onClick={() => printBills(true)} disabled={!active.length}>
                In bill mới/đã sửa
              </Button>
            </Stack>
          }
        />
      </Box>
      {prep && (
        <StatRow>
          <Stat label="Số đơn" value={prep.summary.orders} />
          <Stat label="Doanh thu dự kiến" value={formatVnd(prep.summary.revenue)} />
          {isAdmin(me) && prep.summary.profit != null && <Stat label="Lãi dự kiến" value={formatVnd(prep.summary.profit)} />}
          <Stat label="Chưa xếp ca" value={prep.summary.unslotted} />
          <Stat
            label="Theo tòa"
            value={
              <Typography variant="body2">
                {Object.entries(prep.summary.byLocation)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(' · ')}
              </Typography>
            }
          />
        </StatRow>
      )}

      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="h6">① Tổng theo món</Typography>
        <FormControlLabel className="no-print" control={<Switch checked={byTrip} onChange={(e) => setByTrip(e.target.checked)} />} label="Gộp theo lượt ship" />
      </Stack>
      {!prep?.products.length ? (
        <Empty>Chưa có đơn ngày này.</Empty>
      ) : (
        <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">Soạn</TableCell>
                <TableCell>Món</TableCell>
                <TableCell align="right">Tổng</TableCell>
                <TableCell align="right">Tồn</TableCell>
                <TableCell align="right">Cần nấu thêm</TableCell>
                {cols.map((c) => (
                  <TableCell key={c.label} align="right">
                    {c.label}
                  </TableCell>
                ))}
                <TableCell align="right">Số đơn</TableCell>
                <TableCell align="right">Doanh thu</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {prep.products.map((p) => (
                <TableRow key={p.productId} sx={{ opacity: p.checked ? 0.5 : 1 }}>
                  <TableCell padding="checkbox">
                    <Checkbox checked={p.checked} onChange={(e) => check(p.productId, e.target.checked)} />
                  </TableCell>
                  <TableCell sx={{ textDecoration: p.checked ? 'line-through' : undefined }}>{p.name}</TableCell>
                  <TableCell align="right">
                    <b>{p.qty}</b> {p.unit}
                  </TableCell>
                  <TableCell align="right" sx={{ color: p.stock != null && p.stock < 0 ? 'error.main' : undefined }}>
                    {p.stock == null ? '—' : qtyText(p.stock)}
                  </TableCell>
                  <TableCell align="right" sx={{ color: p.toMake ? undefined : 'text.disabled' }}>
                    {p.toMake ? <b>{qtyText(p.toMake)}</b> : 0}
                  </TableCell>
                  {cols.map((c) => {
                    const v = c.keys.reduce((s, k) => s + (p.bySlot[k] ?? 0), 0);
                    return (
                      <TableCell key={c.label} align="right">
                        {v || ''}
                      </TableCell>
                    );
                  })}
                  <TableCell align="right">{p.orders}</TableCell>
                  <TableCell align="right">{formatVnd(p.revenue)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <ShoppingSection day={day} admin={isAdmin(me)} />

      <Typography variant="h6">③ Danh sách giao</Typography>
      {delivery.map((sec) => (
        <Box key={sec.title} sx={{ mb: 1 }}>
          {sec.groups[0][0] !== sec.title && (
            <Typography variant="subtitle1" fontWeight={600} sx={{ mt: 1 }}>
              {sec.title}
            </Typography>
          )}
          {sec.groups.map(([group, list]) => (
            <Box key={group} sx={{ mb: 2, breakInside: 'avoid' }}>
              <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 1 }}>
                {group} · {list.length} đơn
              </Typography>
              <TableContainer component={Paper} variant="outlined">
                <Table size="small">
                  <TableBody>
                    {list.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell sx={{ width: 110, px: 1, whiteSpace: 'nowrap' }}>
                          {stopOf.get(o.id)?.label ?? ''} {slotLabel(o.slotMinutes)}
                          <br />
                          <b>
                            {o.locationCode}/{o.room}
                          </b>
                        </TableCell>
                        <TableCell sx={{ px: 1 }}>
                          <b>{o.customerName}</b>{' '}
                          <Typography component="span" variant="caption" color="text.secondary">
                            {o.code}
                          </Typography>{' '}
                          — {itemsSummary(o)}
                          {o.note && (
                            <Typography variant="caption" component="div" color="text.secondary">
                              {o.note}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right" sx={{ width: 90, px: 1, whiteSpace: 'nowrap' }}>
                          {formatVnd(o.total)}
                          <br />
                          {o.paid ? 'Đã thu' : <b>Thu tiền</b>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}
