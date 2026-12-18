import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import ReplayIcon from '@mui/icons-material/Replay';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  CustomerView,
  customerSearchText,
  daysBetween,
  formatVnd,
  matches,
  normalizeLocation,
  OrderView,
  parseOrderMessage,
  ProductView,
  slotLabel,
  splitRoomLocation,
  todayVN,
  toMainQty,
} from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, errMsg } from '../api';
import { DateBar } from '../components';
import { useConfig, useCustomers, useProducts } from '../data';
import { useToast } from '../toast';

type NewCustomer = { name: string; phone: string };
const NEW = -1;

const customerLabel = (c: CustomerView) => `${c.name}${c.locationCode ? ` – ${c.locationCode}${c.room ? `/${c.room}` : ''}` : ''}`;

export function OrderForm({ order, date: initialDate, onClose }: { order?: OrderView | null; date: string; onClose: () => void }) {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const toast = useToast();

  const [date, setDate] = useState(order?.date ?? initialDate);
  const [customer, setCustomer] = useState<CustomerView | null>(null);
  const [newCustomer, setNewCustomer] = useState<NewCustomer | null>(null);
  const [locationCode, setLocationCode] = useState<string>(order?.locationCode ?? '');
  const [room, setRoom] = useState(order?.room ?? '');
  const [slot, setSlot] = useState<number | null>(order?.slotMinutes ?? null);
  const [qty, setQty] = useState<Record<number, number>>(() =>
    Object.fromEntries((order?.items ?? []).map((i) => [i.productId, i.qty])),
  );
  // Món đang nhập theo đơn vị phụ (lạng); qty luôn giữ theo đơn vị chính.
  const [subMode, setSubMode] = useState<Record<number, boolean>>({});
  const [note, setNote] = useState(order?.note ?? '');
  const [adjustment, setAdjustment] = useState(order?.adjustment ? String(order.adjustment) : '');
  const [reason, setReason] = useState(order?.adjustmentReason ?? '');
  const [pickup, setPickup] = useState(order?.pickup ?? false);
  const [search, setSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [paste, setPaste] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { data: config } = useConfig();
  const { data: products = [] } = useProducts(date, !!order);
  const { data: customers = [] } = useCustomers();
  const { data: dayOrders = [] } = useQuery({ queryKey: ['orders', date], queryFn: () => api<OrderView[]>(`/orders?date=${date}`) });

  useEffect(() => {
    if (order && customers.length && !customer) setCustomer(customers.find((c) => c.id === order.customerId) ?? null);
  }, [order, customers, customer]);

  const tier = customer?.priceTier ?? 'retail';
  const unitPrice = (p: ProductView) => {
    const existing = order?.items.find((i) => i.productId === p.id);
    if (existing && order?.date === date) return existing.unitPrice; // giá đã chốt
    return (tier === 'wholesale' ? (p.wholesalePrice ?? p.price) : p.price) ?? 0;
  };
  const shown = products.filter((p) => (p.active || qty[p.id]) && (!productSearch || matches(p.name, productSearch)));
  const lines = products.filter((p) => qty[p.id] > 0);
  const total = lines.reduce((s, p) => s + Math.round(qty[p.id] * unitPrice(p)), 0) + (Number(adjustment) || 0);

  const pickCustomer = (c: CustomerView | null) => {
    setCustomer(c);
    setNewCustomer(null);
    if (c) {
      setLocationCode(c.locationCode ?? '');
      setRoom(c.room ?? '');
      if (slot == null && c.defaultSlot != null) setSlot(c.defaultSlot);
      setPickup(c.pickup);
    }
  };

  const repeatLast = async () => {
    if (!customer) return;
    const last = await api<{ slotMinutes: number | null; items: { productId: number; qty: number }[]; note: string | null } | null>(
      `/customers/${customer.id}/last-order`,
    );
    if (!last) return toast({ message: 'Khách chưa có đơn nào', severity: 'info' });
    setQty(Object.fromEntries(last.items.map((i) => [i.productId, i.qty])));
    if (last.slotMinutes != null) setSlot(last.slotMinutes);
    if (last.note) setNote(last.note);
  };

  const applyPaste = () => {
    const r = parseOrderMessage(paste, products, config?.locations.map((l) => l.code));
    const found =
      customers.find(
        (c) => r.room && c.room === r.room && (!r.location || c.locationCode === r.location) && (!r.name || matches([c.name, ...c.aliases].join(' '), r.name)),
      ) ??
      customers.find((c) => r.room && c.room === r.room && (!r.location || c.locationCode === r.location)) ??
      (r.name ? customers.find((c) => [c.name, ...c.aliases].some((n) => matches(n, r.name))) : undefined);
    if (found) pickCustomer(found);
    else if (r.name) {
      setCustomer(null);
      setNewCustomer({ name: r.name, phone: '' });
    }
    if (r.location) setLocationCode(r.location);
    if (r.room) setRoom(r.room);
    const next: Record<number, number> = {};
    for (const i of r.items) if (i.productId) next[i.productId] = (next[i.productId] ?? 0) + i.qty;
    setQty(next);
    const missing = r.items.filter((i) => !i.productId).map((i) => i.text);
    toast({
      message: missing.length ? `Không nhận ra món: ${missing.join(', ')}` : 'Đã điền theo tin nhắn, kiểm tra lại rồi Lưu',
      severity: missing.length ? 'warning' : 'info',
    });
  };

  const warnings: string[] = [];
  if (customer && dayOrders.some((o) => o.customerId === customer.id && o.slotMinutes === slot && o.id !== order?.id && o.deliveryStatus !== 'cancelled')) {
    warnings.push(`${customer.name} đã có đơn ngày này cùng ca ${slotLabel(slot)} — có thể nhập trùng`);
  }
  const today = todayVN();
  if (Math.abs(daysBetween(today, date)) > 7) warnings.push('Ngày giao cách hôm nay hơn 7 ngày');
  if (lines.some((p) => !unitPrice(p))) warnings.push('Có món chưa có giá áp dụng ngày này');

  const setRoomSmart = (v: string) => {
    const split = splitRoomLocation(v);
    if (split) {
      setRoom(split.room);
      setLocationCode(split.location);
    } else setRoom(v);
  };

  const save = async () => {
    setError('');
    if (Number(adjustment) && !reason.trim()) return setError('Điều chỉnh ± cần ghi lý do');
    setBusy(true);
    try {
      const body = {
        date,
        slotMinutes: slot,
        ...(customer ? { customerId: customer.id } : {}),
        ...(newCustomer && !customer ? { newCustomer: { ...newCustomer, locationCode: locationCode || undefined, room: room || undefined } } : {}),
        locationCode: locationCode ? normalizeLocation(locationCode) : null,
        room: room || null,
        note: note || null,
        adjustment: Number(adjustment) || 0,
        adjustmentReason: reason || null,
        pickup,
        items: lines.map((p) => ({ productId: p.id, qty: qty[p.id] })),
        ...(order ? { version: order.version } : {}),
      };
      const saved = await api<OrderView>(order ? `/orders/${order.id}` : '/orders', { method: order ? 'PUT' : 'POST', body });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['summary'] });
      if (newCustomer) qc.invalidateQueries({ queryKey: ['customers'] });
      toast(`Đã lưu đơn ${saved.customerName} · ${formatVnd(saved.total)}`);
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const options = useMemo(() => customers.filter((c) => !c.archived), [customers]);
  const inSub = (p: ProductView) => !!(subMode[p.id] && p.subUnit && p.subUnitFactor);
  const toSub = (p: ProductView, q: number) => Math.round((q / p.subUnitFactor!) * 1000) / 1000;
  const step = (p: ProductView) => (inSub(p) || !p.allowDecimal ? 1 : 0.5);
  const change = (p: ProductView, d: number) =>
    setQty((q) => {
      const cur = q[p.id] ?? 0;
      const next = inSub(p) ? toMainQty(toSub(p, cur) + d, p.subUnitFactor!) : Math.round((cur + d) * 1000) / 1000;
      return { ...q, [p.id]: Math.max(0, next) };
    });

  return (
    <Dialog open onClose={onClose} fullScreen={mobile} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 1 }}>{order ? `Sửa đơn ${order.code}` : 'Đơn mới'}</DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 1.5, sm: 3 } }}>
        <Stack spacing={1.5}>
          <DateBar day={date} onChange={setDate} />

          {!order && (
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                fullWidth
                placeholder='Dán tin Zalo: "C Mi 707 H2 2 ngô nếp 1 cánh"'
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
              />
              <Button variant="outlined" onClick={applyPaste} disabled={!paste.trim()}>
                Điền
              </Button>
            </Stack>
          )}

          <Autocomplete
            options={[...options, { id: NEW } as CustomerView]}
            value={customer}
            onChange={(_, v, __, details) => {
              if (v?.id === NEW) {
                setCustomer(null);
                setNewCustomer({ name: (details?.option as { inputValue?: string })?.inputValue ?? search, phone: '' });
              } else pickCustomer(v);
            }}
            onInputChange={(_, v, reason) => reason === 'input' && setSearch(v)}
            getOptionLabel={(c) => (c.id === NEW ? '' : customerLabel(c))}
            filterOptions={(opts, s) => {
              const hits = opts
                .filter((c) => c.id !== NEW)
                .filter((c) => !s.inputValue || matches(customerSearchText(c), s.inputValue))
                .slice(0, 30);
              return s.inputValue ? [...hits, { id: NEW, name: s.inputValue, inputValue: s.inputValue } as CustomerView & { inputValue: string }] : hits;
            }}
            renderOption={(props, c) => (
              <li {...props} key={c.id}>
                {c.id === NEW ? (
                  <Typography color="primary">+ Khách mới “{c.name}”</Typography>
                ) : (
                  <Box>
                    <Typography>{customerLabel(c)}</Typography>
                    {(c.aliases.length > 0 || c.phone) && (
                      <Typography variant="caption" color="text.secondary">
                        {[c.aliases.join(', '), c.phone].filter(Boolean).join(' · ')}
                      </Typography>
                    )}
                  </Box>
                )}
              </li>
            )}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            renderInput={(p) => <TextField {...p} label="Khách (tên, phòng hoặc SĐT)" autoFocus={!order} />}
          />

          {newCustomer && (
            <Stack direction="row" spacing={1}>
              <TextField size="small" label="Tên khách mới" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} sx={{ flex: 2 }} />
              <TextField size="small" label="SĐT (tuỳ chọn)" value={newCustomer.phone} inputMode="tel" onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} sx={{ flex: 1 }} />
            </Stack>
          )}

          {!!customer?.addresses.length && (
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
              {[{ locationCode: customer.locationCode ?? '', room: customer.room }, ...customer.addresses].map((a, i) => (
                <Chip
                  key={i}
                  label={`${a.locationCode}${a.room ? `/${a.room}` : ''}`}
                  color={a.locationCode === locationCode && (a.room ?? '') === room ? 'primary' : 'default'}
                  onClick={() => {
                    setLocationCode(a.locationCode);
                    setRoom(a.room ?? '');
                  }}
                />
              ))}
            </Stack>
          )}

          <Stack direction="row" spacing={1} alignItems="center">
            <TextField select size="small" label="Tòa" value={locationCode} onChange={(e) => setLocationCode(e.target.value)} sx={{ minWidth: 110 }}>
              <MenuItem value="">—</MenuItem>
              {config?.locations.map((l) => (
                <MenuItem key={l.code} value={l.code}>
                  {l.code}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Phòng" value={room} onChange={(e) => setRoomSmart(e.target.value)} sx={{ width: 110 }} />
            <FormControlLabel control={<Checkbox checked={pickup} onChange={(e) => setPickup(e.target.checked)} />} label="Tự lấy" />
            {customer && !order && (
              <Button startIcon={<ReplayIcon />} onClick={repeatLast} size="small">
                Lặp lại đơn gần nhất
              </Button>
            )}
          </Stack>

          <Box>
            <Typography variant="caption" color="text.secondary">
              Ca giao
            </Typography>
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
              {config?.slots
                .filter((s) => s.active || s.minutes === slot)
                .map((s) => (
                  <Chip key={s.minutes} label={slotLabel(s.minutes)} color={slot === s.minutes ? 'primary' : 'default'} onClick={() => setSlot(s.minutes)} />
                ))}
              <Chip label="Chưa xếp ca" color={slot == null ? 'primary' : 'default'} variant="outlined" onClick={() => setSlot(null)} />
            </Stack>
          </Box>

          <TextField size="small" placeholder="Tìm món (không dấu)…" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1 }}>
            {shown.map((p) => {
              const q = qty[p.id] ?? 0;
              return (
                <Paper
                  key={p.id}
                  variant="outlined"
                  sx={{ p: 1, borderColor: q ? 'primary.main' : undefined, bgcolor: q ? 'action.selected' : undefined, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => !q && change(p, step(p))}
                >
                  <Typography variant="body2" fontWeight={500} noWrap title={p.name}>
                    {p.name}
                  </Typography>
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Typography variant="caption" color="text.secondary">
                      {formatVnd(unitPrice(p))}/{p.unit}
                    </Typography>
                    {p.subUnit && p.subUnitFactor && (
                      <ToggleButtonGroup
                        exclusive
                        size="small"
                        value={inSub(p) ? 'sub' : 'main'}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(_, v) => v && setSubMode((m) => ({ ...m, [p.id]: v === 'sub' }))}
                        sx={{ '& .MuiToggleButton-root': { py: 0, px: 0.75, fontSize: 12, textTransform: 'none' } }}
                      >
                        <ToggleButton value="main">{p.unit}</ToggleButton>
                        <ToggleButton value="sub">{p.subUnit}</ToggleButton>
                      </ToggleButtonGroup>
                    )}
                  </Stack>
                  {q > 0 && (
                    <Stack direction="row" alignItems="center" justifyContent="space-between" onClick={(e) => e.stopPropagation()}>
                      <IconButton size="small" onClick={() => change(p, -step(p))} aria-label={`Bớt ${p.name}`}>
                        <RemoveIcon />
                      </IconButton>
                      {inSub(p) ? (
                        <TextField
                          variant="standard"
                          value={toSub(p, q)}
                          type="number"
                          slotProps={{ htmlInput: { step: 1, min: 0, style: { textAlign: 'center', width: 48 } } }}
                          onChange={(e) => setQty((x) => ({ ...x, [p.id]: Math.max(0, toMainQty(Number(e.target.value), p.subUnitFactor!)) }))}
                        />
                      ) : p.allowDecimal ? (
                        <TextField
                          variant="standard"
                          value={q}
                          type="number"
                          slotProps={{ htmlInput: { step: 0.1, min: 0, style: { textAlign: 'center', width: 48 } } }}
                          onChange={(e) => setQty((x) => ({ ...x, [p.id]: Math.max(0, Number(e.target.value)) }))}
                        />
                      ) : (
                        <Typography fontWeight={700}>{q}</Typography>
                      )}
                      <IconButton size="small" onClick={() => change(p, step(p))} aria-label={`Thêm ${p.name}`}>
                        <AddIcon />
                      </IconButton>
                    </Stack>
                  )}
                  {q > 0 && inSub(p) && (
                    <Typography variant="caption" color="text.secondary" component="div" textAlign="center">
                      {toSub(p, q).toLocaleString('vi-VN')} {p.subUnit} = {q.toLocaleString('vi-VN')} {p.unit}
                    </Typography>
                  )}
                </Paper>
              );
            })}
          </Box>

          {lines.length > 0 && (
            <Box>
              {lines.map((p) => (
                <Stack key={p.id} direction="row" justifyContent="space-between">
                  <Typography variant="body2">
                    {p.name} × {qty[p.id]}
                  </Typography>
                  <Typography variant="body2">{formatVnd(Math.round(qty[p.id] * unitPrice(p)))}</Typography>
                </Stack>
              ))}
            </Box>
          )}

          <TextField size="small" label="Ghi chú (giao giờ, để cửa, gọi trước…)" value={note} onChange={(e) => setNote(e.target.value)} />
          <Stack direction="row" spacing={1}>
            <TextField size="small" label="Điều chỉnh ±" type="number" value={adjustment} onChange={(e) => setAdjustment(e.target.value)} sx={{ width: 140 }} />
            {Number(adjustment) !== 0 && adjustment !== '' && (
              <TextField size="small" label="Lý do (bắt buộc)" value={reason} onChange={(e) => setReason(e.target.value)} sx={{ flex: 1 }} required />
            )}
          </Stack>

          {warnings.map((w) => (
            <Alert key={w} severity="warning">
              {w}
            </Alert>
          ))}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 2 }}>
        <Typography variant="h6">{formatVnd(total)}</Typography>
        <Stack direction="row" spacing={1}>
          <Button onClick={onClose}>Đóng</Button>
          <Button variant="contained" onClick={save} disabled={busy || !lines.length || (!customer && !newCustomer?.name)}>
            Lưu
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
