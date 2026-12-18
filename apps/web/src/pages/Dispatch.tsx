import PushPinIcon from '@mui/icons-material/PushPin';
import SendIcon from '@mui/icons-material/Send';
import ShuffleIcon from '@mui/icons-material/Shuffle';
import WarningIcon from '@mui/icons-material/WarningAmber';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { DispatchPlanView, DispatchSettings, DispatchStopView, formatVnd, OrderView, slotLabel } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errMsg, isAdmin, useDay, useMe } from '../api';
import { DateBar, Empty, Stat, StatRow } from '../components';
import { useConfig } from '../data';
import { useToast } from '../toast';
import { itemsSummary } from './Orders';

type Plan = DispatchPlanView & { unplanned: number[] };

export function DispatchPage() {
  const [day, setDay] = useDay();
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const qc = useQueryClient();
  const toast = useToast();
  const { data: plan, isLoading } = useQuery({ queryKey: ['dispatch', day], queryFn: () => api<Plan | null>(`/dispatch/${day}`) });
  const { data: orders = [] } = useQuery({ queryKey: ['orders', day], queryFn: () => api<OrderView[]>(`/orders?date=${day}`) });
  const { data: config } = useConfig(day);
  const [runDlg, setRunDlg] = useState<{ maxConcurrent: number; maxPerTrip: number } | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; s: DispatchStopView } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const orderOf = new Map(orders.map((o) => [o.id, o]));
  const shippers = config?.shippers ?? [];
  const shipper = (id: number | null) => shippers.find((s) => s.id === id);

  const post = async (path: string, body?: unknown, msg?: string) => {
    setBusy(true);
    try {
      const r = await api<Plan>(`/dispatch/${day}/${path}`, { body: body ?? {} });
      qc.setQueryData(['dispatch', day], r);
      qc.invalidateQueries({ queryKey: ['orders', day] });
      if (msg) toast(msg);
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const move = (orderId: number, shipperId: number, seq?: number) => post('move', { orderId, shipperId, seq }, 'Đã chuyển — đơn được ghim');

  const toggleOff = async (shipperId: number, off: boolean) => {
    try {
      await api(`/config/shippers/${shipperId}/availability/${day}`, { method: 'PUT', body: { off } });
      qc.invalidateQueries({ queryKey: ['config'] });
      toast(off ? 'Đã cho nghỉ hôm nay — bấm Xếp lại' : 'Đã bật lại — bấm Xếp lại');
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  const trips = plan?.trips ?? [];
  const stopsBy = (trip: number, sid: number | null) => plan!.stops.filter((s) => s.trip === trip && s.shipperId === sid).sort((a, b) => a.seq - b.seq);

  return (
    <Box>
      <DateBar
        day={day}
        onChange={setDay}
        right={
          admin && (
            <Stack direction="row" spacing={1}>
              <Button
                startIcon={<ShuffleIcon />}
                variant="outlined"
                disabled={busy}
                onClick={() =>
                  setRunDlg({
                    maxConcurrent: plan?.settings.maxConcurrent ?? config?.dispatch.maxConcurrent ?? 2,
                    maxPerTrip: plan?.settings.maxPerTrip ?? config?.dispatch.maxPerTrip ?? 50,
                  })
                }
              >
                Xếp lại
              </Button>
              <Button startIcon={<SendIcon />} variant="contained" disabled={busy || !plan} onClick={() => post('finalize', undefined, 'Đã chốt & gửi tuyến cho người ship')}>
                Chốt & gửi
              </Button>
            </Stack>
          )
        }
      />

      {admin && (
        <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 1 }} alignItems="center">
          <Typography variant="body2" color="text.secondary">
            Người ship hôm nay:
          </Typography>
          {shippers
            .filter((s) => s.active)
            .map((s) => (
              <Chip
                key={s.id}
                label={s.offToday ? `${s.name} (nghỉ)` : s.name}
                sx={{ bgcolor: s.offToday ? undefined : s.color, color: s.offToday ? undefined : '#fff' }}
                variant={s.offToday ? 'outlined' : 'filled'}
                onClick={() => toggleOff(s.id, !s.offToday)}
              />
            ))}
        </Stack>
      )}

      {plan && plan.unplanned.length > 0 && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          {plan.unplanned.length} đơn mới/đã sửa chưa có trong tuyến — bấm Xếp lại.
        </Alert>
      )}
      {!isLoading && !plan && <Empty>Chưa xếp ship ngày này.{admin ? ' Bấm “Xếp lại”.' : ''}</Empty>}

      {plan && (
        <>
          <Stack direction="row" spacing={1} sx={{ mb: 1 }} alignItems="center">
            <Chip label={plan.status === 'final' ? 'Đã chốt & gửi' : 'Nháp'} color={plan.status === 'final' ? 'success' : 'default'} />
            <Typography variant="body2" color="text.secondary">
              Phiên bản {plan.version}
              {plan.matchRate != null ? ` · giữ nguyên kết quả tự động ${Math.round(plan.matchRate * 100)}%` : ''}
            </Typography>
          </Stack>
          <StatRow>
            {plan.summary.map((s) => (
              <Stat
                key={s.shipperId}
                label={shipper(s.shipperId)?.name ?? `#${s.shipperId}`}
                value={`${s.orders} đơn · ${s.trips} lượt`}
                hint={
                  <>
                    {s.totalMinutes} phút (lượt dài nhất {s.longestTrip}′)
                    {s.warnings.map((w) => (
                      <Box key={w} sx={{ color: 'warning.dark' }}>
                        ⚠ {w}
                      </Box>
                    ))}
                  </>
                }
              />
            ))}
          </StatRow>

          {trips.map((t) => {
            const sids = [...new Set([...t.active, ...plan.stops.filter((s) => s.trip === t.index).map((s) => s.shipperId)])];
            return (
              <Box key={t.index} sx={{ mb: 2.5 }}>
                <Typography variant="subtitle1" fontWeight={600}>
                  Lượt {t.index + 1} · {t.slots.map((s) => slotLabel(s)).join(', ')}
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: `repeat(${Math.max(sids.length, 1)}, 1fr)` }, gap: 1 }}>
                  {sids.map((sid) => {
                    const list = stopsBy(t.index, sid);
                    const sh = shipper(sid);
                    return (
                      <Paper
                        key={String(sid)}
                        variant="outlined"
                        sx={{ p: 1, borderTop: 4, borderTopColor: sh?.color ?? 'grey.400', minHeight: 60 }}
                        onDragOver={(e) => admin && sid != null && e.preventDefault()}
                        onDrop={() => drag != null && sid != null && move(drag, sid, list.length + 1)}
                      >
                        <Typography variant="subtitle2">
                          {sh?.name ?? 'Chưa có người'} · {list.length} đơn · {list.at(-1)?.cumulative ?? 0}′
                        </Typography>
                        {list.map((s, i) => {
                          const o = orderOf.get(s.orderId);
                          return (
                            <Box key={s.orderId}>
                              <Box
                                draggable={admin}
                                onDragStart={() => setDrag(s.orderId)}
                                onDragEnd={() => setDrag(null)}
                                onDragOver={(e) => admin && sid != null && e.preventDefault()}
                                onDrop={(e) => {
                                  e.stopPropagation();
                                  if (drag != null && sid != null && drag !== s.orderId) move(drag, sid, i + 1);
                                }}
                                onClick={(e) => admin && setMenu({ el: e.currentTarget, s })}
                                sx={{ py: 0.75, px: 0.5, borderRadius: 1, cursor: admin ? 'grab' : undefined, '&:hover': { bgcolor: 'action.hover' } }}
                              >
                                <Stack direction="row" justifyContent="space-between" spacing={1}>
                                  <Typography variant="body2" fontWeight={600}>
                                    {s.label.replace(/^.*\(/, '(')} {o?.locationCode}/{o?.room} {o?.customerName}
                                    <Typography component="span" variant="caption" color="text.secondary" fontWeight={400}>
                                      {' '}
                                      {o?.code}
                                    </Typography>
                                    {s.manual && <PushPinIcon sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} titleAccess="Sửa tay" />}
                                    {s.overCap && <WarningIcon color="warning" sx={{ fontSize: 16, ml: 0.5, verticalAlign: 'middle' }} titleAccess="Quá trần" />}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                                    +{s.minutes}′ = {s.cumulative}′{s.eta != null ? ` · ~${slotLabel(s.eta)}` : ''}
                                  </Typography>
                                </Stack>
                                <Typography variant="caption" color="text.secondary" component="div">
                                  {slotLabel(o?.slotMinutes)} · {o ? itemsSummary(o) : ''} · {formatVnd(o?.total)}
                                  {o?.note ? ` · ${o.note}` : ''}
                                </Typography>
                              </Box>
                              {s.returnAfter && (
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'right' }}>
                                  hết lượt, về nhà +{plan.settings.returnHome}′ = {s.cumulative + plan.settings.returnHome}′
                                </Typography>
                              )}
                            </Box>
                          );
                        })}
                      </Paper>
                    );
                  })}
                </Box>
              </Box>
            );
          })}
        </>
      )}

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        {menu && [
          ...shippers
            .filter((s) => s.active && s.id !== menu.s.shipperId)
            .map((s) => (
              <MenuItem
                key={s.id}
                onClick={() => {
                  move(menu.s.orderId, s.id);
                  setMenu(null);
                }}
              >
                Chuyển cho {s.name}
              </MenuItem>
            )),
          <Divider key="d" />,
          <MenuItem
            key="up"
            disabled={menu.s.seq <= 1}
            onClick={() => {
              move(menu.s.orderId, menu.s.shipperId!, menu.s.seq - 1);
              setMenu(null);
            }}
          >
            Giao sớm hơn ↑
          </MenuItem>,
          <MenuItem
            key="down"
            disabled={menu.s.seq >= stopsBy(menu.s.trip, menu.s.shipperId).length}
            onClick={() => {
              move(menu.s.orderId, menu.s.shipperId!, menu.s.seq + 1);
              setMenu(null);
            }}
          >
            Giao muộn hơn ↓
          </MenuItem>,
          menu.s.manual && (
            <MenuItem
              key="unpin"
              onClick={() => {
                post('unpin', { orderId: menu.s.orderId }, 'Đã bỏ ghim — lần Xếp lại sau sẽ xếp tự động');
                setMenu(null);
              }}
            >
              Bỏ ghim
            </MenuItem>
          ),
        ]}
      </Menu>

      <Dialog open={!!runDlg} onClose={() => setRunDlg(null)}>
        <DialogTitle>Xếp ship tự động</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Đơn đã sửa tay (📌) giữ nguyên. Tham số dưới đây chỉ áp dụng cho ngày này.
          </Typography>
          {runDlg && (
            <Stack spacing={2}>
              <TextField label="Số người ship cùng lúc" type="number" value={runDlg.maxConcurrent} onChange={(e) => setRunDlg({ ...runDlg, maxConcurrent: Number(e.target.value) })} />
              <TextField label="Trần 1 lượt (phút, gồm quay về)" type="number" value={runDlg.maxPerTrip} onChange={(e) => setRunDlg({ ...runDlg, maxPerTrip: Number(e.target.value) })} />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRunDlg(null)}>Đóng</Button>
          <Button
            variant="contained"
            onClick={() => {
              // Chỉ gửi giá trị khác cấu hình chung làm ghi đè của ngày; còn lại luôn theo cấu hình chung (#18).
              const overrides = Object.fromEntries(
                Object.entries(runDlg!).filter(([k, v]) => v !== config?.dispatch[k as keyof DispatchSettings]),
              );
              post('run', { overrides }, 'Đã xếp ship');
              setRunDlg(null);
            }}
          >
            Xếp
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
