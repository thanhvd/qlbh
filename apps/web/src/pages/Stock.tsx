import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  addDays,
  formatDate,
  formatVnd,
  IngredientView,
  matches,
  StockAlertView,
  StockEntryInput,
  StockEntryView,
  StockItemDetail,
  StockItemKind,
  StockItemView,
  StockKind,
  StockLotView,
  StockReason,
  StockUsageLine,
  todayVN,
} from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, errMsg, isAdmin, useMe } from '../api';
import { DateBar, Empty } from '../components';
import { useProducts } from '../data';
import { useToast } from '../toast';

const qtyText = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const KIND_LABEL: Record<StockItemKind, string> = { product: 'Món', raw: 'Nguyên liệu thô', semi: 'Bán thành phẩm' };
const REASON_LABEL: Record<StockReason, string> = { expired: 'hết hạn', damaged: 'hỏng', other: 'khác' };
const entryLabel = (e: StockEntryView) =>
  e.kind === 'in' ? 'Nhập' : e.kind === 'produce' ? 'Nấu' : e.kind === 'discard' ? 'Huỷ' : e.reason ? 'Huỷ cả lô' : 'Kiểm kê';
const STATUS: Record<StockLotView['status'], { label: string; color: 'error' | 'warning' | 'default' | 'success' }> = {
  expired: { label: 'Hết hạn', color: 'error' },
  expiring: { label: 'Sắp hết hạn', color: 'warning' },
  ok: { label: 'Còn hạn', color: 'success' },
  empty: { label: 'Hết hàng', color: 'default' },
};

/** Món + nguyên liệu để chọn khi nhập/nấu (kèm hạn dùng mặc định để tự điền HSD). */
interface ItemOpt {
  key: string;
  kind: StockItemKind;
  name: string;
  unit: string;
  shelfLifeDays: number | null;
}
function useItemOptions(): ItemOpt[] {
  const { data: products = [] } = useProducts(undefined, true);
  const { data: ings = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => api<IngredientView[]>('/ingredients') });
  return useMemo(
    () => [
      ...products.map((p) => ({ key: `product:${p.id}`, kind: 'product' as const, name: p.name, unit: p.unit, shelfLifeDays: p.shelfLifeDays })),
      ...ings.map((i) => ({ key: `ingredient:${i.id}`, kind: i.kind, name: i.name, unit: i.unit, shelfLifeDays: i.shelfLifeDays })),
    ],
    [products, ings],
  );
}

const useRefresh = () => {
  const qc = useQueryClient();
  return () => ['stock', 'prep'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
};

/** Mở form phiếu kho: tạo mới (kind + mặt hàng hoặc lô) hoặc sửa phiếu có sẵn. */
type EntryTarget =
  | { mode: 'create'; kind: StockKind; key?: string; lot?: StockLotView & { unit: string; name: string } }
  | { mode: 'edit'; entry: StockEntryView; unit: string; name: string; itemKind: StockItemKind };

function EntryDialog({ target, day, onClose }: { target: EntryTarget; day: string; onClose: () => void }) {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const toast = useToast();
  const refresh = useRefresh();
  const items = useItemOptions();
  const editing = target.mode === 'edit' ? target.entry : null;
  const kind: StockKind = editing ? editing.kind : (target as { kind: StockKind }).kind;
  const isLot = kind === 'in' || kind === 'produce';
  const lot = target.mode === 'create' ? target.lot : undefined;

  const [key, setKey] = useState<string | null>(target.mode === 'create' ? (target.key ?? null) : null);
  const [date, setDate] = useState(editing?.date ?? day);
  const [qty, setQty] = useState(editing ? String(editing.qty) : '');
  const [all, setAll] = useState(false);
  const [mfgDate, setMfgDate] = useState(editing?.mfgDate ?? day);
  const [expDate, setExpDate] = useState(editing?.expDate ?? '');
  const [expTouched, setExpTouched] = useState(!!editing);
  const [unitCost, setUnitCost] = useState(editing?.unitCost != null ? String(editing.unitCost) : '');
  const [reason, setReason] = useState<StockReason>(editing?.reason ?? (lot?.status === 'expired' ? 'expired' : 'damaged'));
  const [note, setNote] = useState(editing?.note ?? '');
  const [usages, setUsages] = useState<StockUsageLine[]>(editing?.usages ?? []);
  const [usagesTouched, setUsagesTouched] = useState(!!editing);
  const [error, setError] = useState('');

  const item = items.find((i) => i.key === key);
  const unit = target.mode === 'edit' ? target.unit : (lot?.unit ?? item?.unit ?? '');
  const itemName = target.mode === 'edit' ? target.name : (lot?.name ?? item?.name ?? '');

  // HSD tự điền = NSX + hạn dùng mặc định, cho tới khi người dùng tự sửa.
  useEffect(() => {
    if (!isLot || expTouched || !item) return;
    setExpDate(item.shelfLifeDays != null && mfgDate ? addDays(mfgDate, item.shelfLifeDays) : '');
  }, [isLot, expTouched, item, mfgDate]);

  // Nấu: lượng trừ theo công thức, cho sửa; tính lại khi đổi món/số lượng nếu chưa sửa tay.
  useEffect(() => {
    if (kind !== 'produce' || usagesTouched || !key || !(Number(qty) > 0)) return;
    const t = setTimeout(() => {
      api<StockUsageLine[]>(`/stock/usage-preview?${new URLSearchParams({ key, qty })}`)
        .then(setUsages)
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [kind, key, qty, usagesTouched]);

  const ingOpts = items.filter((i) => i.key.startsWith('ingredient:') && !usages.some((u) => `ingredient:${u.ingredientId}` === i.key));

  const save = async () => {
    setError('');
    const body: StockEntryInput = {
      kind,
      date,
      qty: all ? undefined : Number(qty),
      note: note || null,
      ...(isLot ? { mfgDate, expDate: expDate || null } : {}),
      ...(kind === 'in' && admin ? { unitCost: unitCost === '' ? null : Number(unitCost) } : {}),
      ...(kind === 'discard' ? { reason } : {}),
      ...(kind === 'produce' ? { usages: usages.map((u) => ({ ingredientId: u.ingredientId, qty: u.qty })) } : {}),
    };
    try {
      if (editing) {
        await api(`/stock/entries/${editing.id}`, { method: 'PATCH', body });
        toast('Đã sửa phiếu');
      } else {
        const res = await api<StockEntryView>('/stock/entries', {
          body: { ...body, key: key ?? undefined, lotId: lot?.id, all: kind === 'discard' && all ? true : undefined },
        });
        toast(res.diff !== undefined ? `Đã kiểm kê, lệch ${res.diff > 0 ? '+' : ''}${qtyText(res.diff)} ${unit}` : 'Đã lưu phiếu');
      }
      refresh();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const title = editing
    ? `Sửa phiếu ${entryLabel(editing).toLowerCase()} · ${itemName}`
    : { in: 'Nhập kho', produce: 'Nấu', discard: `Huỷ · lô #${lot?.id}`, count: `Kiểm kê · lô #${lot?.id}` }[kind];
  const pickable = items.filter((i) => (kind === 'produce' ? i.kind !== 'raw' : true));
  const qtyLabel = kind === 'count' ? 'Số đếm thực tế (cuối ngày)' : kind === 'discard' ? 'Số huỷ' : kind === 'produce' ? 'Số lượng nấu ra' : 'Số lượng nhập';

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          {isLot && !editing && (
            <Autocomplete
              options={pickable}
              groupBy={(o) => KIND_LABEL[o.kind]}
              getOptionLabel={(o) => `${o.name} (${o.unit})`}
              value={item ?? null}
              onChange={(_, v) => {
                setKey(v?.key ?? null);
                setUsagesTouched(false);
              }}
              renderInput={(p) => <TextField {...p} label="Mặt hàng" autoFocus={!key} />}
            />
          )}
          {lot && (
            <Typography color="text.secondary">
              {lot.name} · lô #{lot.id} · HSD {lot.expDate ? formatDate(lot.expDate) : 'không hạn'} · hệ thống tính còn {qtyText(lot.remaining)} {lot.unit}
            </Typography>
          )}
          <Stack direction="row" spacing={1}>
            <TextField label="Ngày" type="date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            {!all && (
              <TextField
                label={qtyLabel}
                type="number"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                slotProps={{ input: { endAdornment: unit }, htmlInput: { min: 0, step: 'any' } }}
                sx={{ flex: 1 }}
                autoFocus={!!key || !isLot}
              />
            )}
          </Stack>
          {kind === 'discard' && !editing && (
            <FormControlLabel control={<Checkbox checked={all} onChange={(e) => setAll(e.target.checked)} />} label="Huỷ cả lô (số còn về 0)" />
          )}
          {kind === 'discard' && (
            <TextField select label="Lý do" value={reason} onChange={(e) => setReason(e.target.value as StockReason)}>
              <MenuItem value="expired">Hết hạn</MenuItem>
              <MenuItem value="damaged">Hỏng</MenuItem>
              <MenuItem value="other">Khác</MenuItem>
            </TextField>
          )}
          {isLot && (
            <Stack direction="row" spacing={1}>
              <TextField label="NSX" type="date" value={mfgDate} onChange={(e) => setMfgDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField
                label="HSD"
                type="date"
                value={expDate}
                onChange={(e) => {
                  setExpTouched(true);
                  setExpDate(e.target.value);
                }}
                helperText={expDate ? '' : 'Trống = không hết hạn'}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>
          )}
          {kind === 'in' && admin && (
            <TextField
              label={`Giá nhập (đ/${unit || 'đơn vị'})`}
              type="number"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              helperText="Tuỳ chọn. Chỉ lưu trên phiếu, không đổi bảng giá nguyên liệu."
            />
          )}
          {kind === 'produce' && (
            <Box>
              <Typography variant="subtitle2">Nguyên liệu bị trừ</Typography>
              {!usages.length && (
                <Typography variant="body2" color="text.secondary">
                  {key ? 'Không trừ nguyên liệu nào (chưa có công thức).' : 'Chọn mặt hàng để lấy theo công thức.'}
                </Typography>
              )}
              {usages.map((u, idx) => (
                <Stack key={u.ingredientId} direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                  <Typography sx={{ flex: 1 }}>{u.name}</Typography>
                  <TextField
                    size="small"
                    type="number"
                    value={u.qty}
                    onChange={(e) => {
                      setUsagesTouched(true);
                      setUsages(usages.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)));
                    }}
                    slotProps={{ input: { endAdornment: u.unit }, htmlInput: { min: 0, step: 'any' } }}
                    sx={{ width: 150 }}
                  />
                  <IconButton
                    aria-label="Bỏ dòng"
                    onClick={() => {
                      setUsagesTouched(true);
                      setUsages(usages.filter((_, i) => i !== idx));
                    }}
                  >
                    <DeleteIcon />
                  </IconButton>
                </Stack>
              ))}
              <Autocomplete
                size="small"
                sx={{ mt: 1 }}
                options={ingOpts}
                getOptionLabel={(o) => `${o.name} (${o.unit})`}
                value={null}
                onChange={(_, v) => {
                  if (!v) return;
                  setUsagesTouched(true);
                  setUsages([...usages, { ingredientId: Number(v.key.slice(11)), name: v.name, unit: v.unit, qty: 0 }]);
                }}
                renderInput={(p) => <TextField {...p} label="Thêm nguyên liệu bị trừ" />}
              />
            </Box>
          )}
          <TextField label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ bỏ</Button>
        <Button variant="contained" onClick={save} disabled={isLot && !editing && !key}>
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Lô và lịch sử phiếu của một mặt hàng. */
function ItemDialog({ itemKey, day, onClose, open }: { itemKey: string; day: string; onClose: () => void; open: (t: EntryTarget) => void }) {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const toast = useToast();
  const refresh = useRefresh();
  const { data: d } = useQuery({ queryKey: ['stock', 'item', itemKey, day], queryFn: () => api<StockItemDetail>(`/stock/items/${itemKey}?date=${day}`) });
  if (!d) return null;
  const remove = async (e: StockEntryView) => {
    const lotNote = e.kind === 'in' || e.kind === 'produce' ? ' Các phiếu huỷ/kiểm kê của lô này cũng bị xoá.' : '';
    if (!confirm(`Xoá phiếu ${entryLabel(e).toLowerCase()} ngày ${formatDate(e.date)}?${lotNote}`)) return;
    try {
      await api(`/stock/entries/${e.id}`, { method: 'DELETE' });
      refresh();
    } catch (err) {
      toast({ message: errMsg(err), severity: 'error' });
    }
  };
  const lotFor = (l: StockLotView) => ({ ...l, unit: d.unit, name: d.name });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {d.name} <Chip size="small" label={KIND_LABEL[d.kind]} />
      </DialogTitle>
      <DialogContent dividers>
        <Typography sx={{ mb: 1 }}>
          Tồn cuối ngày {formatDate(day)}:{' '}
          <Box component="b" sx={{ color: d.qty < 0 ? 'error.main' : undefined }}>
            {qtyText(d.qty)} {d.unit}
          </Box>
          {d.deficit > 0 && ` (thiếu ${qtyText(d.deficit)} chưa có lô bù)`}
          {` · hạn dùng mặc định: ${d.shelfLifeDays == null ? 'không' : `${d.shelfLifeDays} ngày`}`}
        </Typography>

        <Typography variant="subtitle2">Lô</Typography>
        <TableContainer component={Paper} variant="outlined" sx={{ mb: 2 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Lô</TableCell>
                <TableCell>NSX</TableCell>
                <TableCell>HSD</TableCell>
                <TableCell align="right">Ban đầu</TableCell>
                <TableCell align="right">Còn</TableCell>
                {admin && <TableCell align="right">Giá nhập</TableCell>}
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {d.lots.map((l) => (
                <TableRow key={l.id} sx={{ opacity: l.status === 'empty' ? 0.5 : 1 }}>
                  <TableCell>
                    #{l.id} {l.kind === 'in' ? 'nhập' : 'nấu'}
                  </TableCell>
                  <TableCell>{formatDate(l.mfgDate)}</TableCell>
                  <TableCell>
                    {l.expDate ? formatDate(l.expDate) : '—'} <Chip size="small" variant="outlined" color={STATUS[l.status].color} label={STATUS[l.status].label} />
                  </TableCell>
                  <TableCell align="right">{qtyText(l.initialQty)}</TableCell>
                  <TableCell align="right">
                    <b>{qtyText(l.remaining)}</b>
                  </TableCell>
                  {admin && <TableCell align="right">{l.unitCost != null ? formatVnd(l.unitCost) : ''}</TableCell>}
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Button size="small" onClick={() => open({ mode: 'create', kind: 'count', lot: lotFor(l) })}>
                      Kiểm kê
                    </Button>
                    <Button size="small" color="error" onClick={() => open({ mode: 'create', kind: 'discard', lot: lotFor(l) })}>
                      Huỷ
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!d.lots.length && (
                <TableRow>
                  <TableCell colSpan={7}>Chưa có lô.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <Typography variant="subtitle2">Lịch sử phiếu</Typography>
        <TableContainer component={Paper} variant="outlined" sx={{ mb: 2 }}>
          <Table size="small">
            <TableBody>
              {d.entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(e.date)}</TableCell>
                  <TableCell>
                    {entryLabel(e)}
                    {e.lotId != null && ` lô #${e.lotId}`}
                    {e.kind === 'discard' && e.reason && ` (${REASON_LABEL[e.reason]})`}
                    {e.kind === 'count' && e.reason && ` (${REASON_LABEL[e.reason]})`}
                    {(e.kind === 'in' || e.kind === 'produce') && ` → lô #${e.id}`}
                    {e.usages.length > 0 && (
                      <Typography variant="caption" component="div" color="text.secondary">
                        Trừ: {e.usages.map((u) => `${u.name} ${qtyText(u.qty)} ${u.unit}`).join(', ')}
                      </Typography>
                    )}
                    {e.note && (
                      <Typography variant="caption" component="div" color="text.secondary">
                        {e.note}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {e.kind === 'count' ? 'còn ' : ''}
                    {qtyText(e.qty)} {d.unit}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Button size="small" onClick={() => open({ mode: 'edit', entry: e, unit: d.unit, name: d.name, itemKind: d.kind })}>
                      Sửa
                    </Button>
                    {admin && (
                      <IconButton size="small" aria-label="Xoá phiếu" onClick={() => remove(e)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {d.usedBy.length > 0 && (
          <>
            <Typography variant="subtitle2">Bị trừ khi nấu</Typography>
            <Table size="small">
              <TableBody>
                {d.usedBy.map((u) => (
                  <TableRow key={u.entryId}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(u.date)}</TableCell>
                    <TableCell>Nấu {u.name}</TableCell>
                    <TableCell align="right">
                      −{qtyText(u.qty)} {d.unit}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => open({ mode: 'create', kind: 'in', key: d.key })}>Nhập</Button>
        {d.kind !== 'raw' && <Button onClick={() => open({ mode: 'create', kind: 'produce', key: d.key })}>Nấu</Button>}
        <Box sx={{ flex: 1 }} />
        <Button onClick={onClose}>Đóng</Button>
      </DialogActions>
    </Dialog>
  );
}

export function StockPage() {
  const toast = useToast();
  const refresh = useRefresh();
  const [day, setDay] = useState(todayVN());
  const [kind, setKind] = useState<StockItemKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<string | null>(null);
  const [entry, setEntry] = useState<EntryTarget | null>(null);
  const { data: items = [], isLoading } = useQuery({ queryKey: ['stock', day], queryFn: () => api<StockItemView[]>(`/stock?date=${day}`) });
  const { data: alerts = [] } = useQuery({ queryKey: ['stock', 'alerts', day], queryFn: () => api<StockAlertView[]>(`/stock/alerts?date=${day}`) });

  const discardLot = async (a: StockAlertView) => {
    if (!confirm(`Huỷ cả lô #${a.lotId} ${a.name} (còn ${qtyText(a.remaining)} ${a.unit})?`)) return;
    try {
      await api('/stock/entries', { body: { kind: 'discard', lotId: a.lotId, date: day, all: true, reason: a.status === 'expired' ? 'expired' : 'other' } });
      toast(`Đã huỷ lô #${a.lotId}`);
      refresh();
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
    }
  };

  const shown = items.filter((i) => (kind === 'all' || i.kind === kind) && matches(i.name, q));
  return (
    <Box>
      <DateBar
        day={day}
        onChange={setDay}
        right={
          <Stack direction="row" spacing={1}>
            <Button startIcon={<AddIcon />} variant="contained" onClick={() => setEntry({ mode: 'create', kind: 'in' })}>
              Nhập
            </Button>
            <Button startIcon={<AddIcon />} variant="contained" onClick={() => setEntry({ mode: 'create', kind: 'produce' })}>
              Nấu
            </Button>
          </Stack>
        }
      />

      {alerts.length > 0 && (
        <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderColor: 'warning.main' }}>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            Cảnh báo hạn dùng
          </Typography>
          {alerts.map((a) => (
            <Stack key={a.lotId} direction="row" spacing={1} alignItems="center" sx={{ py: 0.25 }}>
              <Chip size="small" color={a.status === 'expired' ? 'error' : 'warning'} label={a.status === 'expired' ? 'Hết hạn' : 'Sắp hết hạn'} />
              <Typography sx={{ flex: 1, cursor: 'pointer' }} onClick={() => setDetail(a.key)}>
                {a.name} · lô #{a.lotId} · HSD {formatDate(a.expDate)} · còn <b>{qtyText(a.remaining)}</b> {a.unit}
              </Typography>
              <Button size="small" color="error" onClick={() => discardLot(a)}>
                Huỷ lô
              </Button>
            </Stack>
          ))}
        </Paper>
      )}

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1, flexWrap: 'wrap' }} useFlexGap>
        {(['all', 'product', 'semi', 'raw'] as const).map((k) => (
          <Chip key={k} label={k === 'all' ? 'Tất cả' : KIND_LABEL[k]} color={kind === k ? 'primary' : 'default'} onClick={() => setKind(k)} />
        ))}
        <TextField size="small" placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: 1, minWidth: 160 }} />
      </Stack>

      {!isLoading && !items.length ? (
        <Empty>Chưa có phiếu kho nào. Bấm "Nhập" hoặc "Nấu" để bắt đầu.</Empty>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Mặt hàng</TableCell>
                <TableCell>Loại</TableCell>
                <TableCell align="right">Tồn cuối ngày</TableCell>
                <TableCell align="right">Hết hạn</TableCell>
                <TableCell align="right">Sắp hết hạn</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((i) => (
                <TableRow key={i.key} hover sx={{ cursor: 'pointer' }} onClick={() => setDetail(i.key)}>
                  <TableCell>{i.name}</TableCell>
                  <TableCell>{KIND_LABEL[i.kind]}</TableCell>
                  <TableCell align="right" sx={{ color: i.qty < 0 ? 'error.main' : undefined, whiteSpace: 'nowrap' }}>
                    <b>{qtyText(i.qty)}</b> {i.unit}
                  </TableCell>
                  <TableCell align="right" sx={{ color: i.expiredQty ? 'error.main' : 'text.disabled' }}>
                    {qtyText(i.expiredQty)}
                  </TableCell>
                  <TableCell align="right" sx={{ color: i.expiringQty ? 'warning.main' : 'text.disabled' }}>
                    {qtyText(i.expiringQty)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {detail && <ItemDialog itemKey={detail} day={day} onClose={() => setDetail(null)} open={setEntry} />}
      {entry && <EntryDialog target={entry} day={day} onClose={() => setEntry(null)} />}
    </Box>
  );
}
