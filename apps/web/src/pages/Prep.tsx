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
import { compareRoom, DispatchPlanView, formatVnd, OrderView, PrepView, slotLabel } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, isAdmin, useDay, useMe } from '../api';
import { DateBar, Empty, Stat, StatRow } from '../components';
import { useConfig } from '../data';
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

export function PrepPage() {
  const [day, setDay] = useDay();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [byTrip, setByTrip] = useState(false);
  const [labels, setLabels] = useState(false);
  const { data: prep } = useQuery({ queryKey: ['prep', day], queryFn: () => api<PrepView>(`/prep/${day}`) });
  const { data: orders = [] } = useQuery({ queryKey: ['orders', day], queryFn: () => api<OrderView[]>(`/orders?date=${day}`) });
  const { data: plan } = useQuery({ queryKey: ['dispatch', day], queryFn: () => api<DispatchPlanView | null>(`/dispatch/${day}`) });
  const { data: config } = useConfig();

  const cols = useMemo(() => {
    if (!prep) return [];
    if (!byTrip) return prep.slots.map((s) => ({ label: slotLabel(s), keys: [s == null ? 'none' : String(s)] }));
    return tripsOf(prep.slots, prep.mergeWindow).map((t) => ({ label: t.label, keys: t.slots.map((s) => (s == null ? 'none' : String(s))) }));
  }, [prep, byTrip]);

  const active = orders.filter((o) => o.deliveryStatus !== 'cancelled');
  const stopOf = new Map(plan?.stops.map((s) => [s.orderId, s]) ?? []);
  const shipperName = (id: number | null) => config?.shippers.find((s) => s.id === id)?.name ?? 'Chưa xếp';
  const delivery = useMemo(() => {
    const sorted = [...active].sort((a, b) => {
      const sa = stopOf.get(a.id);
      const sb = stopOf.get(b.id);
      if (sa && sb) return sa.trip - sb.trip || (sa.shipperId ?? 0) - (sb.shipperId ?? 0) || sa.seq - sb.seq;
      if (sa || sb) return sa ? -1 : 1;
      return (a.slotMinutes ?? 9999) - (b.slotMinutes ?? 9999) || (a.locationCode ?? '').localeCompare(b.locationCode ?? '') || compareRoom(a.room, b.room);
    });
    const groups = new Map<string, OrderView[]>();
    for (const o of sorted) {
      const s = stopOf.get(o.id);
      const key = o.pickup ? 'Tự lấy' : s ? `Lượt ${s.trip + 1} · ${shipperName(s.shipperId)}` : 'Chưa xếp ship';
      groups.set(key, [...(groups.get(key) ?? []), o]);
    }
    return [...groups.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, plan, config]);

  const check = async (productId: number, checked: boolean) => {
    await api(`/prep/${day}/check`, { body: { productId, checked } });
    qc.invalidateQueries({ queryKey: ['prep', day] });
  };

  const printLabels = () => {
    setLabels(true);
    setTimeout(() => {
      window.print();
      setLabels(false);
    }, 100);
  };

  if (labels) return <Labels orders={delivery.flatMap(([, l]) => l)} stopLabel={(o) => stopOf.get(o.id)?.label ?? ''} />;

  return (
    <Box>
      <Box className="no-print">
        <DateBar
          day={day}
          onChange={setDay}
          right={
            <Stack direction="row" spacing={1}>
              <Button startIcon={<PrintIcon />} onClick={() => window.print()}>
                In A4
              </Button>
              <Button startIcon={<PrintIcon />} variant="outlined" onClick={printLabels} disabled={!active.length}>
                In nhãn túi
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

      <Typography variant="h6">② Danh sách giao</Typography>
      {delivery.map(([group, list]) => (
        <Box key={group} sx={{ mb: 2, breakInside: 'avoid' }}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 1 }}>
            {group} · {list.length} đơn
          </Typography>
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableBody>
                {list.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell sx={{ width: 80, px: 1, whiteSpace: 'nowrap' }}>
                      {stopOf.get(o.id)?.label.replace(/^.*\(/, '(') ?? ''} {slotLabel(o.slotMinutes)}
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
  );
}

/** Nhãn dán túi hàng: 2 cột × 5 hàng = 10 nhãn/trang A4. */
function Labels({ orders, stopLabel }: { orders: OrderView[]; stopLabel: (o: OrderView) => string }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridAutoRows: '54mm', gap: '2mm', p: '5mm', bgcolor: '#fff' }}>
      {orders.map((o) => (
        <Box key={o.id} sx={{ border: '1px dashed #999', p: 1, overflow: 'hidden', breakInside: 'avoid', fontSize: 13 }}>
          <Stack direction="row" justifyContent="space-between">
            <b style={{ fontSize: 16 }}>
              {o.locationCode}/{o.room}
            </b>
            <span>{stopLabel(o)}</span>
          </Stack>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{o.customerName}</div>
          <div>{itemsSummary(o)}</div>
          {o.note && <div style={{ fontStyle: 'italic' }}>{o.note}</div>}
          <div style={{ marginTop: 4, fontWeight: 700 }}>
            {formatVnd(o.total)} {o.paid ? '· ĐÃ THU' : ''} · {slotLabel(o.slotMinutes)}
          </div>
        </Box>
      ))}
    </Box>
  );
}
