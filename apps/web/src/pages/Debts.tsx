import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { DebtSummary, formatDate, formatVnd, matches, OrderView } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, errMsg } from '../api';
import { DEBT_BG, Empty, Stat, StatRow } from '../components';
import { useToast } from '../toast';
import { itemsSummary } from './Orders';

export function DebtsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [showPaid, setShowPaid] = useState(false);
  const [showNotDelivered, setShowNotDelivered] = useState(false);
  const include = [showPaid && 'paid', showNotDelivered && 'notDelivered'].filter(Boolean).join(',');
  const [view, setView] = useState<'order' | 'customer'>('order');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [payMenu, setPayMenu] = useState<{ el: HTMLElement; ids: number[]; label: string } | null>(null);
  const { data: rows = [], isLoading } = useQuery({ queryKey: ['debts', include], queryFn: () => api<OrderView[]>(`/debts${include ? `?include=${include}` : ''}`) });
  const { data: sum } = useQuery({ queryKey: ['debts', 'summary'], queryFn: () => api<DebtSummary>('/debts/summary') });

  const shown = rows.filter((o) => !q || matches(`${o.customerName} ${o.locationCode ?? ''} ${o.room ?? ''} ${o.code}`, q));
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['debts'] });
    qc.invalidateQueries({ queryKey: ['orders'] });
  };

  const call = async (path: string, body: unknown, msg?: string, undo?: () => void) => {
    try {
      const r = await api<{ text?: string }>(path, { body });
      refresh();
      if (msg) toast({ message: msg, action: undo ? { label: 'Hoàn tác', onClick: undo } : undefined });
      return r;
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  const pay = (ids: number[], label: string, paymentMethod: 'cash' | 'transfer') =>
    call('/debts/pay', { orderIds: ids, paid: true, paymentMethod }, `Đã thu ${label} (${paymentMethod === 'transfer' ? 'CK' : 'TM'})`, () =>
      call('/debts/pay', { orderIds: ids, paid: false }, 'Đã hoàn tác'),
    );
  const pickPay = (el: HTMLElement, ids: number[], label: string) => setPayMenu({ el, ids, label });
  const remind = (ids: number[], delta: 1 | -1) => call('/debts/remind', { orderIds: ids, delta });
  const copyMessage = async (ids: number[]) => {
    const r = await call('/debts/message', { orderIds: ids });
    if (!r?.text) return;
    try {
      await navigator.clipboard.writeText(r.text);
      toast(`Đã chép tin và +1 lần nhắc: “${r.text}”`);
    } catch {
      prompt('Chép tin nhắn này:', r.text);
    }
    setSelected(new Set());
  };
  const editNote = async (o: OrderView) => {
    const note = prompt(`Ghi chú nợ — ${o.customerName}`, o.debtNote ?? '');
    if (note === null) return;
    try {
      await api(`/orders/${o.id}/status`, { method: 'PATCH', body: { debtNote: note } });
      refresh();
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  const byCustomer = useMemo(() => {
    const m = new Map<number, OrderView[]>();
    for (const o of shown.filter((x) => x.debtStatus === 'owing')) m.set(o.customerId, [...(m.get(o.customerId) ?? []), o]);
    return [...m.values()].sort((a, b) => b.reduce((s, o) => s + o.total, 0) - a.reduce((s, o) => s + o.total, 0));
  }, [shown]);

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Box>
      <StatRow>
        <Stat label="Tổng còn nợ" value={formatVnd(sum?.totalOwing)} />
        <Stat label="Đơn / khách nợ" value={`${sum?.orders ?? '…'} / ${sum?.customers ?? '…'}`} />
        <Stat label="Đơn đã nhắc" value={sum?.reminded ?? '…'} />
        <Stat label="Nhắc từ 3 lần" value={sum?.reminded3 ?? '…'} />
      </StatRow>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }} alignItems="center">
        <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v) => v && setView(v)}>
          <ToggleButton value="order">Theo đơn</ToggleButton>
          <ToggleButton value="customer">Theo khách</ToggleButton>
        </ToggleButtonGroup>
        <Chip label="Đã thu" color={showPaid ? 'primary' : 'default'} variant={showPaid ? 'filled' : 'outlined'} onClick={() => setShowPaid(!showPaid)} aria-pressed={showPaid} />
        <Chip label="Chưa giao" color={showNotDelivered ? 'primary' : 'default'} variant={showNotDelivered ? 'filled' : 'outlined'} onClick={() => setShowNotDelivered(!showNotDelivered)} aria-pressed={showNotDelivered} />
        <TextField size="small" placeholder="Tìm khách/phòng/mã" value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 160 }} />
        {selected.size > 0 && (
          <Button variant="contained" startIcon={<ContentCopyIcon />} onClick={() => copyMessage([...selected])}>
            Chép tin đòi tiền ({selected.size})
          </Button>
        )}
      </Stack>

      {!isLoading && !shown.length && <Empty>{include || q ? 'Không có đơn nào' : 'Không còn ai nợ 🎉'}</Empty>}

      {view === 'order' && (
        <Stack spacing={1}>
          {shown.map((o) => (
            <Paper key={o.id} variant="outlined" sx={{ p: 1, bgcolor: DEBT_BG[o.debtColor], color: o.debtColor === 'grey' ? 'text.secondary' : undefined }}>
              <Stack direction="row" alignItems="center" spacing={1}>
                <Checkbox checked={selected.has(o.id)} onChange={() => toggle(o.id)} inputProps={{ 'aria-label': 'Chọn để chép tin' }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography fontWeight={600}>
                    {o.customerName}{' '}
                    <Typography component="span" variant="body2" color="text.secondary">
                      {o.locationCode}
                      {o.room ? `/${o.room}` : ''} · {formatDate(o.date)} · {o.code}
                      {o.daysOwed ? ` · nợ ${o.daysOwed} ngày` : ''}
                    </Typography>
                  </Typography>
                  <Typography variant="body2" noWrap>
                    {itemsSummary(o)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ cursor: 'pointer' }} onClick={() => editNote(o)}>
                    {o.lastRemindedAt ? `Nhắc gần nhất ${formatDate(o.lastRemindedAt)} · ` : ''}
                    {o.debtNote || 'Thêm ghi chú…'}
                  </Typography>
                </Box>
                <Stack alignItems="flex-end" spacing={0.5}>
                  <Typography fontWeight={700}>{formatVnd(o.total)}</Typography>
                  {o.paid ? (
                    <Chip size="small" color="success" label={o.paidVia === 'debt' ? '✔ Thu nợ' : 'Đã thu'} />
                  ) : (
                    <Stack direction="row" alignItems="center">
                      <Tooltip title="Bớt 1 lần nhắc (bấm nhầm)">
                        <span>
                          <IconButton size="small" disabled={!o.reminderCount} onClick={() => remind([o.id], -1)}>
                            −
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Chip size="small" label={`Nhắc ${o.reminderCount}`} disabled={o.debtStatus !== 'owing'} onClick={() => remind([o.id], 1)} />
                      <Button size="small" variant="contained" color="success" onClick={(e) => pickPay(e.currentTarget, [o.id], `${o.customerName} ${formatVnd(o.total)}`)} sx={{ ml: 0.5 }}>
                        Đã thu
                      </Button>
                    </Stack>
                  )}
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}

      {view === 'customer' && (
        <Stack spacing={1}>
          {byCustomer.map((list) => {
            const total = list.reduce((s, o) => s + o.total, 0);
            const ids = list.map((o) => o.id);
            const maxRem = Math.max(...list.map((o) => o.reminderCount));
            return (
              <Paper key={list[0].customerId} variant="outlined" sx={{ p: 1.25 }}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 180 }}>
                    <Typography fontWeight={600}>
                      {list[0].customerName}{' '}
                      <Typography component="span" variant="body2" color="text.secondary">
                        {list[0].locationCode}
                        {list[0].room ? `/${list[0].room}` : ''}
                      </Typography>
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {list.length} đơn: {list.map((o) => formatDate(o.date).slice(0, 5)).join(', ')} · {maxRem ? `Đã nhắc ${maxRem} lần` : 'Chưa nhắc'}
                    </Typography>
                  </Box>
                  <Typography fontWeight={700}>{formatVnd(total)}</Typography>
                  <Button size="small" startIcon={<ContentCopyIcon />} onClick={() => copyMessage(ids)}>
                    Chép tin
                  </Button>
                  <Button size="small" variant="contained" color="success" onClick={(e) => pickPay(e.currentTarget, ids, `hết ${list[0].customerName} ${formatVnd(total)}`)}>
                    Thu hết
                  </Button>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}

      <Menu anchorEl={payMenu?.el} open={!!payMenu} onClose={() => setPayMenu(null)}>
        {(['cash', 'transfer'] as const).map((m) => (
          <MenuItem
            key={m}
            onClick={() => {
              if (payMenu) pay(payMenu.ids, payMenu.label, m);
              setPayMenu(null);
            }}
          >
            {m === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
