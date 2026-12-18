import AddIcon from '@mui/icons-material/Add';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PaidIcon from '@mui/icons-material/Paid';
import DeliveredIcon from '@mui/icons-material/TaskAlt';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers';
import { addDays, compareRoom, DaySummary, formatVnd, matches, OrderView, slotLabel } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { PointerEvent, useMemo, useRef, useState } from 'react';
import { api, errMsg, isAdmin, useDay, useMe } from '../api';
import { DateBar, DEBT_BG, Empty, Stat, StatRow } from '../components';
import { useConfig } from '../data';
import { useToast } from '../toast';
import { OrderForm } from './OrderForm';

export const itemsSummary = (o: OrderView) => o.items.map((i) => `${i.productName} ×${i.qty}`).join(', ');

/** Cột "Thu nợ" chỉ đọc: Còn nợ / Nhắc N lần / ✔ Thu nợ. */
export function debtLabel(o: OrderView) {
  if (o.paid && o.paidVia === 'debt') return '✔ Thu nợ';
  if (o.debtStatus === 'owing') return o.reminderCount ? `Nhắc ${o.reminderCount} lần` : 'Còn nợ';
  return null;
}

/** Thu tiền / huỷ thu, dùng chung cho Sổ đơn, Thu nợ, Tuyến ship. */
export function usePayActions() {
  const qc = useQueryClient();
  const toast = useToast();
  const setStatus = async (o: OrderView, body: Record<string, unknown>, undo?: Record<string, unknown>, msg?: string) => {
    try {
      await api(`/orders/${o.id}/status`, { method: 'PATCH', body });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['debts'] });
      qc.invalidateQueries({ queryKey: ['summary'] });
      qc.invalidateQueries({ queryKey: ['mine'] });
      if (msg)
        toast({
          message: msg,
          action: undo ? { label: 'Hoàn tác', onClick: () => setStatus(o, undo) } : undefined,
        });
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };
  return setStatus;
}

export function OrderCard({
  o,
  onEdit,
  onMenu,
  onPay,
  showDate,
}: {
  o: OrderView;
  onEdit?: () => void;
  onMenu?: (el: HTMLElement) => void;
  onPay?: (el: HTMLElement) => void;
  showDate?: boolean;
}) {
  const setStatus = usePayActions();
  const cancelled = o.deliveryStatus === 'cancelled';
  const dl = debtLabel(o);
  const markDelivered = () => setStatus(o, { deliveryStatus: 'delivered' }, { deliveryStatus: 'pending' }, `Đã giao ${o.customerName}`);
  const markPaidCash = () => setStatus(o, { paid: true, paymentMethod: 'cash' }, { paid: false }, `Đã thu ${formatVnd(o.total)}`);
  // Vuốt ngang: phải = Đã giao, trái = Đã thu TM. Chỉ nhận khi |dx| > |dy| để không chặn cuộn dọc.
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const swiped = useRef(false);
  const onPointerDown = (e: PointerEvent) => {
    if (cancelled || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, on: false };
    swiped.current = false;
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(my) > 10 && Math.abs(my) >= Math.abs(mx)) drag.current = null; // đang cuộn dọc
      if (Math.abs(mx) <= 10 || Math.abs(mx) <= Math.abs(my)) return;
      d.on = swiped.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDx(mx);
  };
  const onPointerEnd = (commit: boolean) => () => {
    const on = drag.current?.on;
    drag.current = null;
    if (on && commit) {
      if (dx >= 80 && o.deliveryStatus !== 'delivered') markDelivered();
      else if (dx <= -80 && !o.paid) markPaidCash();
    }
    setDx(0);
  };
  return (
    <Paper
      variant="outlined"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd(true)}
      onPointerCancel={onPointerEnd(false)}
      onClickCapture={(e) => {
        if (swiped.current) e.stopPropagation(); // vuốt xong không mở form sửa
        swiped.current = false;
      }}
      sx={{
        touchAction: 'pan-y',
        transform: dx ? `translateX(${dx}px)` : undefined,
        transition: dx ? 'none' : 'transform .15s',
        p: 1.25,
        bgcolor: cancelled ? '#fafafa' : DEBT_BG[o.debtColor],
        opacity: cancelled ? 0.6 : 1,
        color: o.debtColor === 'grey' && !cancelled ? 'text.secondary' : undefined,
      }}
    >
      <Stack direction="row" alignItems="flex-start" spacing={1}>
        <Box sx={{ flex: 1, minWidth: 0, cursor: onEdit ? 'pointer' : undefined }} onClick={onEdit}>
          <Typography fontWeight={600} sx={{ textDecoration: cancelled ? 'line-through' : undefined }}>
            {o.customerName}{' '}
            <Typography component="span" variant="body2" color="text.secondary">
              {o.locationCode ?? ''}
              {o.room ? `/${o.room}` : ''}
              {showDate ? ` · ${dayjs(o.date).format('DD/MM')}` : ''}
              {o.pickup ? ' · Tự lấy' : ''}
              {` · ${o.code}`}
            </Typography>
          </Typography>
          <Typography variant="body2">{itemsSummary(o)}</Typography>
          {(o.note || o.adjustment !== 0) && (
            <Typography variant="caption" color="text.secondary" component="div">
              {[o.note, o.adjustment ? `± ${formatVnd(o.adjustment)} (${o.adjustmentReason})` : ''].filter(Boolean).join(' · ')}
            </Typography>
          )}
          <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: 'wrap', rowGap: 0.5 }}>
            {o.dispatchLabel && <Chip size="small" label={o.dispatchLabel} variant="outlined" />}
            {dl && <Chip size="small" label={dl} color={dl.startsWith('✔') ? 'success' : 'warning'} variant="outlined" />}
            {o.locked && <Chip size="small" icon={<LockIcon />} label="Đã chốt" variant="outlined" />}
            {cancelled && <Chip size="small" label="Đã huỷ" />}
          </Stack>
        </Box>
        <Stack alignItems="flex-end">
          <Typography fontWeight={700}>{formatVnd(o.total)}</Typography>
          <Stack direction="row">
            <Tooltip title={o.deliveryStatus === 'delivered' ? 'Đã giao (bấm để bỏ)' : 'Đánh dấu đã giao'}>
              <span>
                <IconButton
                  disabled={cancelled}
                  color={o.deliveryStatus === 'delivered' ? 'success' : 'default'}
                  onClick={() =>
                    o.deliveryStatus === 'delivered'
                      ? setStatus(o, { deliveryStatus: 'pending' }, { deliveryStatus: 'delivered' }, 'Đã bỏ đánh dấu giao')
                      : markDelivered()
                  }
                >
                  <DeliveredIcon />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={o.paid ? `Đã thu (${o.paymentMethod === 'transfer' ? 'CK' : 'TM'}) — bấm để bỏ` : 'Đánh dấu đã thu'}>
              <span>
                <IconButton
                  disabled={cancelled}
                  color={o.paid ? 'success' : 'default'}
                  onClick={(e) =>
                    o.paid
                      ? setStatus(o, { paid: false }, { paid: true, paymentMethod: o.paymentMethod ?? 'cash' }, 'Đã bỏ đánh dấu thu')
                      : onPay
                        ? onPay(e.currentTarget)
                        : markPaidCash()
                  }
                >
                  <PaidIcon />
                </IconButton>
              </span>
            </Tooltip>
            {onMenu && (
              <IconButton onClick={(e) => onMenu(e.currentTarget)} aria-label="Thêm thao tác">
                <MoreVertIcon />
              </IconButton>
            )}
          </Stack>
        </Stack>
      </Stack>
    </Paper>
  );
}

/** Menu chọn hình thức thu tiền. */
export function PayMenu({ anchor, order, onClose }: { anchor: HTMLElement | null; order: OrderView | null; onClose: () => void }) {
  const setStatus = usePayActions();
  const pay = (method: 'cash' | 'transfer') => {
    if (order) setStatus(order, { paid: true, paymentMethod: method }, { paid: false }, `Đã thu ${formatVnd(order.total)}`);
    onClose();
  };
  return (
    <Menu anchorEl={anchor} open={!!anchor} onClose={onClose}>
      <MenuItem onClick={() => pay('cash')}>Tiền mặt</MenuItem>
      <MenuItem onClick={() => pay('transfer')}>Chuyển khoản</MenuItem>
    </Menu>
  );
}

export function OrdersPage() {
  const [day, setDay] = useDay();
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const qc = useQueryClient();
  const toast = useToast();
  const setStatus = usePayActions();
  const { data: config } = useConfig();
  const { data: orders = [], isLoading } = useQuery({ queryKey: ['orders', day], queryFn: () => api<OrderView[]>(`/orders?date=${day}`) });
  const { data: summary } = useQuery({ queryKey: ['summary', day], queryFn: () => api<DaySummary>(`/orders/summary?date=${day}`) });

  const [editing, setEditing] = useState<OrderView | null | undefined>(undefined);
  const [menu, setMenu] = useState<{ el: HTMLElement; o: OrderView } | null>(null);
  const [pay, setPay] = useState<{ el: HTMLElement; o: OrderView } | null>(null);
  const [dup, setDup] = useState<{ o: OrderView; date: string } | null>(null);
  const [filter, setFilter] = useState({ q: '', slot: '', loc: '', shipper: '', undelivered: false, unpaid: false });

  const shown = useMemo(
    () =>
      orders
        .filter((o) => !filter.q || matches(`${o.customerName} ${o.room ?? ''} ${o.locationCode ?? ''} ${o.code}`, filter.q))
        .filter((o) => !filter.slot || String(o.slotMinutes ?? 'none') === filter.slot)
        .filter((o) => !filter.loc || o.locationCode === filter.loc)
        .filter((o) => !filter.shipper || String(o.shipperId) === filter.shipper)
        .filter((o) => !filter.undelivered || o.deliveryStatus === 'pending')
        .filter((o) => !filter.unpaid || (!o.paid && o.deliveryStatus !== 'cancelled'))
        .sort(
          (a, b) =>
            (a.slotMinutes ?? 9999) - (b.slotMinutes ?? 9999) ||
            (a.locationCode ?? '').localeCompare(b.locationCode ?? '') ||
            compareRoom(a.room, b.room),
        ),
    [orders, filter],
  );
  const groups = useMemo(() => {
    const m = new Map<string, OrderView[]>();
    for (const o of shown) {
      const k = slotLabel(o.slotMinutes);
      m.set(k, [...(m.get(k) ?? []), o]);
    }
    return [...m.entries()];
  }, [shown]);
  const slotsInDay = [...new Set(orders.map((o) => o.slotMinutes))].sort((a, b) => (a ?? 9999) - (b ?? 9999));

  const toggleClose = async () => {
    try {
      await api(`/config/closed-days/${day}`, { method: summary?.closed ? 'DELETE' : 'POST' });
      qc.invalidateQueries({ queryKey: ['summary'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      toast(summary?.closed ? 'Đã mở sổ' : 'Đã chốt sổ — chỉ admin sửa được đơn ngày này');
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  const duplicate = async () => {
    if (!dup) return;
    try {
      await api(`/orders/${dup.o.id}/duplicate`, { body: { date: dup.date } });
      toast(`Đã nhân bản sang ${dayjs(dup.date).format('DD/MM')}`);
      qc.invalidateQueries({ queryKey: ['orders'] });
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
    setDup(null);
  };

  const remove = async (o: OrderView) => {
    if (!confirm(`Xoá hẳn đơn ${o.customerName}? (Huỷ thì vẫn giữ lại, xoá thì không còn trong sổ)`)) return;
    try {
      await api(`/orders/${o.id}`, { method: 'DELETE' });
      qc.invalidateQueries({ queryKey: ['orders'] });
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  return (
    <Box>
      <DateBar
        day={day}
        onChange={setDay}
        right={
          admin && (
            <Button startIcon={summary?.closed ? <LockOpenIcon /> : <LockIcon />} onClick={toggleClose} size="small">
              {summary?.closed ? 'Mở sổ' : 'Chốt sổ'}
            </Button>
          )
        }
      />
      <StatRow>
        <Stat label="Số đơn" value={summary?.orders ?? '…'} />
        <Stat label="Doanh thu" value={formatVnd(summary?.revenue)} hint={admin && summary?.profit != null ? `Lãi ${formatVnd(summary.profit)}` : undefined} />
        <Stat label="Chưa giao" value={summary?.notDelivered ?? '…'} />
        <Stat label="Chưa thu" value={formatVnd(summary?.unpaidAmount)} />
      </StatRow>

      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
        <TextField size="small" placeholder="Tìm tên/phòng/mã" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} sx={{ width: 150 }} />
        <TextField select size="small" label="Ca" value={filter.slot} onChange={(e) => setFilter({ ...filter, slot: e.target.value })} sx={{ width: 110 }}>
          <MenuItem value="">Tất cả</MenuItem>
          {slotsInDay.map((s) => (
            <MenuItem key={String(s)} value={String(s ?? 'none')}>
              {slotLabel(s)}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Tòa" value={filter.loc} onChange={(e) => setFilter({ ...filter, loc: e.target.value })} sx={{ width: 100 }}>
          <MenuItem value="">Tất cả</MenuItem>
          {config?.locations.map((l) => (
            <MenuItem key={l.code} value={l.code}>
              {l.code}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Người ship" value={filter.shipper} onChange={(e) => setFilter({ ...filter, shipper: e.target.value })} sx={{ width: 130 }}>
          <MenuItem value="">Tất cả</MenuItem>
          {config?.shippers.map((s) => (
            <MenuItem key={s.id} value={String(s.id)}>
              {s.name}
            </MenuItem>
          ))}
        </TextField>
        <Chip label="Chưa giao" color={filter.undelivered ? 'primary' : 'default'} onClick={() => setFilter({ ...filter, undelivered: !filter.undelivered })} />
        <Chip label="Chưa thu" color={filter.unpaid ? 'primary' : 'default'} onClick={() => setFilter({ ...filter, unpaid: !filter.unpaid })} />
      </Stack>

      {!isLoading && !shown.length && <Empty>Chưa có đơn. Bấm + để thêm.</Empty>}
      {groups.map(([label, list]) => (
        <Box key={label} sx={{ mb: 2 }}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
            {label} · {list.length} đơn · {formatVnd(list.reduce((s, o) => s + (o.deliveryStatus === 'cancelled' ? 0 : o.total), 0))}
          </Typography>
          <Stack spacing={1}>
            {list.map((o) => (
              <OrderCard
                key={o.id}
                o={o}
                onEdit={() => setEditing(o)}
                onMenu={(el) => setMenu({ el, o })}
                onPay={(el) => setPay({ el, o })}
              />
            ))}
          </Stack>
        </Box>
      ))}

      <Fab color="primary" sx={{ position: 'fixed', right: 20, bottom: { xs: 80, md: 24 } }} onClick={() => setEditing(null)} aria-label="Thêm đơn" className="no-print">
        <AddIcon />
      </Fab>

      {editing !== undefined && <OrderForm order={editing} date={day} onClose={() => setEditing(undefined)} />}
      <PayMenu anchor={pay?.el ?? null} order={pay?.o ?? null} onClose={() => setPay(null)} />

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem
          onClick={() => {
            setEditing(menu!.o);
            setMenu(null);
          }}
        >
          Sửa
        </MenuItem>
        <MenuItem
          onClick={() => {
            setDup({ o: menu!.o, date: addDays(day, 1) });
            setMenu(null);
          }}
        >
          Nhân bản sang ngày khác
        </MenuItem>
        {menu?.o.deliveryStatus === 'cancelled' ? (
          <MenuItem
            onClick={() => {
              setStatus(menu!.o, { deliveryStatus: 'pending' }, undefined, 'Đã khôi phục đơn');
              setMenu(null);
            }}
          >
            Khôi phục đơn
          </MenuItem>
        ) : (
          <MenuItem
            onClick={() => {
              setStatus(menu!.o, { deliveryStatus: 'cancelled' }, { deliveryStatus: menu!.o.deliveryStatus }, 'Đã huỷ đơn (không tính doanh thu)');
              setMenu(null);
            }}
          >
            Huỷ đơn
          </MenuItem>
        )}
        {admin && (
          <MenuItem
            sx={{ color: 'error.main' }}
            onClick={() => {
              remove(menu!.o);
              setMenu(null);
            }}
          >
            Xoá
          </MenuItem>
        )}
      </Menu>

      <Dialog open={!!dup} onClose={() => setDup(null)}>
        <DialogTitle>Nhân bản đơn {dup?.o.customerName}</DialogTitle>
        <DialogContent>
          <DatePicker value={dup ? dayjs(dup.date) : null} onChange={(v) => v && dup && setDup({ ...dup, date: v.format('YYYY-MM-DD') })} format="DD/MM/YYYY" sx={{ mt: 1 }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDup(null)}>Đóng</Button>
          <Button variant="contained" onClick={duplicate}>
            Nhân bản
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
