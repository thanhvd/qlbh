import AddIcon from '@mui/icons-material/Add';
import MergeIcon from '@mui/icons-material/MergeType';
import PriceIcon from '@mui/icons-material/PriceChange';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import { DataGrid, GridColDef } from '@mui/x-data-grid';
import { DatePicker } from '@mui/x-date-pickers';
import { BulkPriceInput, formatDate, formatVnd, matches, PriceTier, ProductDetail, ProductView, todayVN, validatePrice } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { api, errMsg, isAdmin, useMe } from '../api';
import { useProducts } from '../data';
import { useToast } from '../toast';

interface PriceForm {
  tier: PriceTier;
  effectiveFrom: string;
  price: string;
  mode: 'profit' | 'cost';
  value: string;
}
const emptyPrice = (): PriceForm => ({ tier: 'retail', effectiveFrom: todayVN(), price: '', mode: 'profit', value: '' });

function priceBody(f: PriceForm) {
  const price = Number(f.price);
  const v = Number(f.value);
  return { tier: f.tier, effectiveFrom: f.effectiveFrom, price, ...(f.mode === 'profit' ? { profit: v } : { cost: v }) };
}

interface RecipeCost {
  unitCost: number | null;
  missingCost: string[];
  hasRecipe: boolean;
}

/** Giá vốn một đơn vị theo công thức tại ngày (chỉ admin gọi được). */
const useRecipeCost = (productId: number | undefined, date: string, enabled = true) =>
  useQuery({
    queryKey: ['product', productId, 'recipe-cost', date],
    queryFn: () => api<RecipeCost>(`/products/${productId}/recipe-cost?date=${date}`),
    enabled: enabled && productId != null,
  });

const missingText = (names: string[]) => `Chưa tính được giá vốn, thiếu giá: ${names.join(', ')}`;

/** `productId` có thì ở chế độ "Giá vốn" điền sẵn giá vốn theo công thức tại ngày áp dụng (admin sửa được). */
function PriceFields({ f, set, productId }: { f: PriceForm; set: (f: PriceForm) => void; productId?: number }) {
  const { data: rc } = useRecipeCost(productId, f.effectiveFrom);
  const suggest = rc?.unitCost ?? null;
  // Giá trị đã tự điền gần nhất: đổi ngày áp dụng thì chỉ thay khi người dùng chưa sửa ô.
  const lastSuggest = useRef('');
  useEffect(() => {
    if (f.mode === 'cost' && suggest != null && (f.value === '' || f.value === lastSuggest.current)) {
      lastSuggest.current = String(suggest);
      set({ ...f, value: lastSuggest.current });
    }
  }, [suggest]);
  const setMode = (mode: PriceForm['mode']) => {
    if (mode === 'cost' && suggest != null) {
      lastSuggest.current = String(suggest);
      set({ ...f, mode, value: lastSuggest.current });
    } else set({ ...f, mode });
  };
  const profit = f.mode === 'profit' ? Number(f.value) : Number(f.price) - Number(f.value);
  const check = f.price && f.value ? validatePrice(Number(f.price), profit) : null;
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1}>
        <TextField select label="Mức giá" value={f.tier} onChange={(e) => set({ ...f, tier: e.target.value as PriceTier })} sx={{ width: 110 }}>
          <MenuItem value="retail">Lẻ</MenuItem>
          <MenuItem value="wholesale">Sỉ</MenuItem>
        </TextField>
        <DatePicker label="Áp dụng từ" value={dayjs(f.effectiveFrom)} onChange={(v) => v && set({ ...f, effectiveFrom: v.format('YYYY-MM-DD') })} format="DD/MM/YYYY" />
      </Stack>
      <Stack direction="row" spacing={1}>
        <TextField label="Giá bán (đ)" type="number" value={f.price} onChange={(e) => set({ ...f, price: e.target.value })} />
        <TextField select value={f.mode} onChange={(e) => setMode(e.target.value as PriceForm['mode'])} sx={{ width: 110 }}>
          <MenuItem value="profit">Lãi/ĐVT</MenuItem>
          <MenuItem value="cost">Giá vốn</MenuItem>
        </TextField>
        <TextField label={f.mode === 'profit' ? 'Lãi (đ)' : 'Giá vốn (đ)'} type="number" value={f.value} onChange={(e) => set({ ...f, value: e.target.value })} />
      </Stack>
      {rc?.hasRecipe && (
        <Typography variant="caption" color="text.secondary">
          {suggest != null ? `Giá vốn theo công thức ngày ${formatDate(f.effectiveFrom)}: ${formatVnd(suggest)}` : missingText(rc.missingCost)}
        </Typography>
      )}
      {check && (
        <Typography variant="body2" color={check.errors.length ? 'error' : check.warnings.length ? 'warning.main' : 'text.secondary'}>
          Lãi {formatVnd(profit)} ({Number(f.price) ? Math.round((profit / Number(f.price)) * 100) : 0}%) {[...check.errors, ...check.warnings].join('; ')}
        </Typography>
      )}
    </Stack>
  );
}

/** Đơn vị phụ (vd "lạng") + hệ số ra đơn vị chính; để trống tên là không có. */
function SubUnitFields({ unit, subUnit, factor, set }: { unit: string; subUnit: string | null; factor: number | null; set: (v: { subUnit: string | null; subUnitFactor: number | null }) => void }) {
  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <TextField label="Đơn vị phụ" placeholder="lạng" value={subUnit ?? ''} onChange={(e) => set({ subUnit: e.target.value || null, subUnitFactor: factor })} sx={{ width: 130 }} />
      <TextField
        label={`= ? ${unit || 'ĐVT'}`}
        placeholder="0.1"
        type="number"
        value={factor ?? ''}
        onChange={(e) => set({ subUnit, subUnitFactor: e.target.value === '' ? null : Number(e.target.value) })}
        slotProps={{ htmlInput: { step: 0.001, min: 0 } }}
        sx={{ width: 130 }}
      />
    </Stack>
  );
}

/** Hỏi "Cập nhật lại N dòng đơn?"; mặc định không cập nhật: "Giữ giá cũ" được focus khi hộp thoại mở xong (autoFocus bị bẫy focus của hộp thoại cha giành lại); Enter/Esc/bấm ngoài đều là giữ. */
function useAskReprice() {
  const [ask, setAsk] = useState<{ lines: number; from: string; answer: (v: boolean) => void } | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const askReprice = (lines: number, from: string) => new Promise<boolean>((answer) => setAsk({ lines, from, answer }));
  const reply = (v: boolean) => {
    ask?.answer(v);
    setAsk(null);
  };
  const dialog = (
    <Dialog open={!!ask} onClose={() => reply(false)} slotProps={{ transition: { onEntered: () => keepRef.current?.focus() } }}>
      <DialogContent>
        Cập nhật lại {ask?.lines} dòng đơn từ ngày {ask && formatDate(ask.from)} theo giá mới?
      </DialogContent>
      <DialogActions>
        <Button onClick={() => reply(true)}>Cập nhật {ask?.lines} dòng</Button>
        <Button variant="contained" ref={keepRef} onClick={() => reply(false)}>
          Giữ giá cũ
        </Button>
      </DialogActions>
    </Dialog>
  );
  return [askReprice, dialog] as const;
}

function ProductDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const { data: p } = useQuery({ queryKey: ['product', id], queryFn: () => api<ProductDetail>(`/products/${id}`) });
  const { data: rc } = useRecipeCost(id, todayVN(), admin);
  const [edit, setEdit] = useState<Partial<ProductView> | null>(null);
  const [price, setPrice] = useState<PriceForm | null>(null);
  const [error, setError] = useState('');
  const [askReprice, askDialog] = useAskReprice();

  const refresh = (d?: ProductDetail) => {
    if (d) qc.setQueryData(['product', id], d);
    qc.invalidateQueries({ queryKey: ['products'] });
  };

  const saveInfo = async () => {
    try {
      refresh(await api<ProductDetail>(`/products/${id}`, { method: 'PATCH', body: edit }));
      setEdit(null);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const savePrice = async () => {
    if (!price) return;
    setError('');
    try {
      let repriceOrders = false;
      if (price.effectiveFrom < todayVN()) {
        const { lines } = await api<{ lines: number }>(`/products/${id}/reprice-impact?tier=${price.tier}&from=${price.effectiveFrom}`);
        if (lines) repriceOrders = await askReprice(lines, price.effectiveFrom);
      }
      refresh(await api<ProductDetail>(`/products/${id}/prices`, { body: { ...priceBody(price), repriceOrders } }));
      setPrice(null);
      toast('Đã lưu giá mới');
      if (repriceOrders) qc.invalidateQueries({ queryKey: ['orders'] });
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const deletePrice = async (priceId: number) => {
    if (!confirm('Xoá mức giá này? (Đơn đã tạo giữ nguyên giá đã chốt)')) return;
    try {
      refresh(await api<ProductDetail>(`/products/prices/${priceId}`, { method: 'DELETE' }));
    } catch (e) {
      setError(errMsg(e));
    }
  };

  if (!p) return null;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{p.name}</DialogTitle>
      <DialogContent dividers>
        {edit ? (
          <Stack spacing={1.5}>
            <TextField label="Tên món" value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <Stack direction="row" spacing={1}>
              <TextField label="Nhóm" value={edit.group ?? ''} onChange={(e) => setEdit({ ...edit, group: e.target.value })} />
              <TextField label="ĐVT" value={edit.unit ?? ''} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} sx={{ width: 100 }} />
            </Stack>
            <FormControlLabel control={<Checkbox checked={!!edit.allowDecimal} onChange={(e) => setEdit({ ...edit, allowDecimal: e.target.checked })} />} label="Cho phép số lượng lẻ (0,5 kg)" />
            <SubUnitFields unit={edit.unit ?? ''} subUnit={edit.subUnit ?? null} factor={edit.subUnitFactor ?? null} set={(v) => setEdit({ ...edit, ...v })} />
            <TextField
              label="Hạn dùng (ngày)"
              type="number"
              helperText="Tự điền HSD khi nhập/nấu. Để trống nếu không hết hạn."
              value={edit.shelfLifeDays ?? ''}
              onChange={(e) => setEdit({ ...edit, shelfLifeDays: e.target.value === '' ? null : Number(e.target.value) })}
              slotProps={{ htmlInput: { min: 0, step: 1 } }}
              sx={{ width: 220 }}
            />
            <TextField label="Ghi chú" value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
          </Stack>
        ) : (
          <Stack spacing={0.5} sx={{ mb: 2 }}>
            <Typography>
              {p.group || 'Chưa phân nhóm'} · ĐVT {p.unit}
              {p.allowDecimal ? ' · bán lẻ số lượng' : ''}
              {p.subUnit && p.subUnitFactor != null && ` · 1 ${p.subUnit} = ${p.subUnitFactor.toLocaleString('vi-VN')} ${p.unit}`}
              {p.shelfLifeDays != null && ` · hạn dùng ${p.shelfLifeDays} ngày`} · {p.active ? 'Đang bán' : 'Ngừng bán'}
            </Typography>
            <Typography>
              Giá hiện tại: <b>{formatVnd(p.price)}</b>
              {p.profit != null && ` · lãi ${formatVnd(p.profit)} (${p.profitPct}%)`}
              {p.wholesalePrice != null && ` · Sỉ ${formatVnd(p.wholesalePrice)}`}
            </Typography>
            {admin && rc?.hasRecipe && <RecipeProfitLine p={p} rc={rc} />}
            {p.note && <Typography color="text.secondary">{p.note}</Typography>}
          </Stack>
        )}

        {!edit && (
          <>
            <Typography variant="subtitle2" sx={{ mt: 1 }}>
              Lịch sử giá
            </Typography>
            <List dense>
              {p.prices.map((x) => (
                <ListItem
                  key={x.id}
                  secondaryAction={
                    admin && (
                      <IconButton edge="end" onClick={() => deletePrice(x.id)} aria-label="Xoá mức giá">
                        <DeleteIcon />
                      </IconButton>
                    )
                  }
                >
                  <ListItemText
                    primary={`${formatDate(x.effectiveFrom)} · ${x.tier === 'wholesale' ? 'Sỉ' : 'Lẻ'} · ${formatVnd(x.price)}`}
                    secondary={x.profit != null ? `Lãi ${formatVnd(x.profit)}` : undefined}
                  />
                </ListItem>
              ))}
            </List>
            {price && <PriceFields f={price} set={setPrice} productId={id} />}
          </>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        {admin && !edit && !price && (
          <>
            <Button onClick={() => setEdit(p)}>Sửa thông tin</Button>
            <Button
              onClick={async () => {
                try {
                  refresh(await api<ProductDetail>(`/products/${id}`, { method: 'PATCH', body: { active: !p.active } }));
                } catch (e) {
                  setError(errMsg(e));
                }
              }}
            >
              {p.active ? 'Ngừng bán' : 'Bán lại'}
            </Button>
            <Button variant="contained" onClick={() => setPrice({ ...emptyPrice(), price: String(p.price ?? ''), value: String(p.profit ?? '') })}>
              Đổi giá
            </Button>
          </>
        )}
        {edit && (
          <Button variant="contained" onClick={saveInfo}>
            Lưu
          </Button>
        )}
        {price && (
          <Button variant="contained" onClick={savePrice}>
            Lưu giá
          </Button>
        )}
        <Button onClick={() => (edit ? setEdit(null) : price ? setPrice(null) : onClose())}>{edit || price ? 'Huỷ' : 'Đóng'}</Button>
      </DialogActions>
      {askDialog}
    </Dialog>
  );
}

const pctText = (profit: number, price: number) => `${(Math.round((profit / price) * 1000) / 10).toLocaleString('vi-VN')}%`;

/** Lãi thực theo giá vốn công thức hôm nay; cảnh báo khi thấp hơn lãi đang dùng của giá Lẻ (không chặn, không đổi đơn). */
function RecipeProfitLine({ p, rc }: { p: ProductView; rc: RecipeCost }) {
  if (rc.unitCost == null) return <Typography color="text.secondary">{missingText(rc.missingCost)}</Typography>;
  if (p.price == null) return <Typography color="text.secondary">Giá vốn theo công thức: {formatVnd(rc.unitCost)}</Typography>;
  const real = p.price - rc.unitCost;
  const low = p.profit != null && real < p.profit;
  return (
    <Typography color={low ? 'warning.main' : 'text.secondary'} title="Theo công thức hiện tại và giá nguyên liệu hôm nay">
      {low && '⚠ '}Giá vốn theo công thức: {formatVnd(rc.unitCost)} · lãi thực {formatVnd(real)} ({p.price ? pctText(real, p.price) : '—'})
    </Typography>
  );
}

/** Nhập giá vốn (và giá bán nếu đổi) cho nhiều món cùng ngày áp dụng; lãi = giá bán − vốn. */
function BulkPriceDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [date, setDate] = useState(todayVN());
  const [tier, setTier] = useState<PriceTier>('retail');
  const { data: products = [] } = useProducts(date);
  const { data: recipeCosts = {} } = useQuery({
    queryKey: ['products', 'recipe-costs', date],
    queryFn: () => api<Record<number, number | null>>(`/products/recipe-costs?date=${date}`),
  });
  // Ô chưa gõ = undefined: vốn mới để trống, giá bán điền sẵn giá hiện tại.
  const [edits, setEdits] = useState<Record<number, { cost?: string; price?: string }>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [askReprice, askDialog] = useAskReprice();
  const edit = (id: number, v: { cost?: string; price?: string }) => setEdits({ ...edits, [id]: { ...edits[id], ...v } });

  const rows = products.map((p) => {
    const curPrice = tier === 'wholesale' ? p.wholesalePrice : p.price;
    const curProfit = tier === 'wholesale' ? p.wholesaleProfit : p.profit;
    const oldCost = curPrice != null && curProfit != null ? curPrice - curProfit : null;
    const e = edits[p.id] ?? {};
    const priceText = e.price ?? (curPrice == null ? '' : String(curPrice));
    const changed = !!e.cost || (priceText !== '' && Number(priceText) !== curPrice);
    const price = priceText === '' ? null : Number(priceText);
    const cost = e.cost ? Number(e.cost) : oldCost;
    let problem = '';
    if (changed && price == null) problem = 'Thiếu giá bán';
    else if (changed && cost == null) problem = 'Thiếu giá vốn';
    const check = price != null && cost != null ? validatePrice(price, price - cost) : null;
    if (changed && !problem && check?.errors.length) problem = check.errors.join('; ');
    return { p, curPrice, oldCost, e, priceText, changed, price, cost, problem, check };
  });
  const changed = rows.filter((r) => r.changed);

  const reset = (f: () => void) => {
    f();
    setEdits({});
    setError('');
  };

  const save = async () => {
    const bad = changed.find((r) => r.problem);
    if (bad) return setError(`${bad.p.name}: ${bad.problem}`);
    const body: BulkPriceInput = { tier, effectiveFrom: date, items: changed.map((r) => ({ productId: r.p.id, price: r.price!, cost: r.cost! })) };
    setError('');
    setSaving(true);
    try {
      let repriceOrders = false;
      if (date < todayVN()) {
        const { lines } = await api<{ lines: number }>('/products/prices/bulk/impact', { body });
        if (lines) repriceOrders = await askReprice(lines, date);
      }
      const { saved } = await api<{ saved: number }>('/products/prices/bulk', { body: { ...body, repriceOrders } });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product'] });
      if (repriceOrders) qc.invalidateQueries({ queryKey: ['orders'] });
      toast(`Đã lưu giá ${saved} món`);
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} fullScreen>
      <DialogTitle>Nhập giá theo ngày</DialogTitle>
      <DialogContent dividers>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
          <DatePicker label="Áp dụng từ" value={dayjs(date)} onChange={(v) => v && reset(() => setDate(v.format('YYYY-MM-DD')))} format="DD/MM/YYYY" />
          <ToggleButtonGroup exclusive size="small" value={tier} onChange={(_, v) => v && reset(() => setTier(v))}>
            <ToggleButton value="retail">Lẻ</ToggleButton>
            <ToggleButton value="wholesale">Sỉ</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell>Món</TableCell>
              <TableCell align="right">Giá hiện tại</TableCell>
              <TableCell align="right">Vốn cũ</TableCell>
              <TableCell>Vốn mới</TableCell>
              <TableCell>Giá bán</TableCell>
              <TableCell>Lãi</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.p.id} selected={r.changed}>
                <TableCell>
                  {r.p.name} <Typography component="span" variant="caption" color="text.secondary">/{r.p.unit}</Typography>
                </TableCell>
                <TableCell align="right">{r.curPrice == null ? '—' : formatVnd(r.curPrice)}</TableCell>
                <TableCell align="right">{r.oldCost == null ? '—' : formatVnd(r.oldCost)}</TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    type="number"
                    value={r.e.cost ?? ''}
                    // Gợi ý mờ theo công thức: không tính là đã nhập, món chỉ lưu khi gõ vốn hoặc đổi giá bán.
                    placeholder={recipeCosts[r.p.id] != null ? String(recipeCosts[r.p.id]) : undefined}
                    title={recipeCosts[r.p.id] != null ? 'Giá vốn theo công thức' : undefined}
                    onChange={(ev) => edit(r.p.id, { cost: ev.target.value })}
                    sx={{ width: 120 }}
                  />
                </TableCell>
                <TableCell>
                  <TextField size="small" type="number" value={r.priceText} onChange={(ev) => edit(r.p.id, { price: ev.target.value })} sx={{ width: 120 }} />
                </TableCell>
                <TableCell>
                  {r.changed &&
                    (r.problem ? (
                      <Typography variant="body2" color="error">
                        {r.problem}
                      </Typography>
                    ) : (
                      r.check && (
                        <Typography variant="body2" color={r.check.warnings.length ? 'warning.main' : 'text.secondary'}>
                          {formatVnd(r.price! - r.cost!)} ({pctText(r.price! - r.cost!, r.price!)}) {r.check.warnings.join('; ')}
                        </Typography>
                      )
                    ))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" onClick={save} disabled={!changed.length || saving}>
          Lưu {changed.length} món
        </Button>
      </DialogActions>
      {askDialog}
    </Dialog>
  );
}

function NewProductDialog({ groups, onClose }: { groups: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: '', group: '', unit: 'phần', allowDecimal: false, subUnit: null as string | null, subUnitFactor: null as number | null });
  const [price, setPrice] = useState<PriceForm>(emptyPrice());
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await api('/products', { body: { ...f, ...priceBody(price) } });
      qc.invalidateQueries({ queryKey: ['products'] });
      onClose();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Thêm món</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          <TextField label="Tên món (không ghi ngày vào tên)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
          <Stack direction="row" spacing={1}>
            <Autocomplete freeSolo options={groups} value={f.group} onInputChange={(_, v) => setF({ ...f, group: v })} renderInput={(p) => <TextField {...p} label="Nhóm" />} sx={{ flex: 1 }} />
            <TextField label="ĐVT" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} sx={{ width: 100 }} />
          </Stack>
          <FormControlLabel control={<Checkbox checked={f.allowDecimal} onChange={(e) => setF({ ...f, allowDecimal: e.target.checked })} />} label="Cho phép số lượng lẻ (kg)" />
          <SubUnitFields unit={f.unit} subUnit={f.subUnit} factor={f.subUnitFactor} set={(v) => setF({ ...f, ...v })} />
          <PriceFields f={price} set={setPrice} />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" onClick={save} disabled={!f.name || !price.price || !price.value}>
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function MergeDialog({ products, onClose }: { products: ProductView[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [keep, setKeep] = useState<ProductView | null>(null);
  const [merge, setMerge] = useState<ProductView | null>(null);
  const [error, setError] = useState('');
  const save = async () => {
    if (!keep || !merge) return;
    if (!confirm(`Gộp “${merge.name}” vào “${keep.name}”? Mọi dòng đơn của “${merge.name}” chuyển sang “${keep.name}”.`)) return;
    try {
      await api('/products/merge', { body: { keepId: keep.id, mergeId: merge.id } });
      qc.invalidateQueries({ queryKey: ['products'] });
      onClose();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Ghép món trùng</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Autocomplete options={products} getOptionLabel={(p) => p.name} value={keep} onChange={(_, v) => setKeep(v)} renderInput={(p) => <TextField {...p} label="Món giữ lại" />} />
          <Autocomplete
            options={products.filter((p) => p.id !== keep?.id)}
            getOptionLabel={(p) => p.name}
            value={merge}
            onChange={(_, v) => setMerge(v)}
            renderInput={(p) => <TextField {...p} label="Món bị gộp (sẽ bị xoá)" />}
          />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" color="warning" onClick={save} disabled={!keep || !merge}>
          Gộp
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function ProductsPage() {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const { data: products = [], isLoading } = useProducts(undefined, true);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [merging, setMerging] = useState(false);
  const [bulk, setBulk] = useState(false);
  const groups = [...new Set(products.map((p) => p.group).filter(Boolean))].sort();
  const rows = products.filter((p) => (showInactive || p.active) && (!group || p.group === group) && (!q || matches(p.name, q)));

  const cols: GridColDef<ProductView>[] = [
    { field: 'name', headerName: 'Món', flex: 2, minWidth: 150 },
    { field: 'group', headerName: 'Nhóm', flex: 1, minWidth: 90 },
    { field: 'unit', headerName: 'ĐVT', width: 70 },
    { field: 'price', headerName: 'Giá bán', width: 100, type: 'number', valueFormatter: (v: number | null) => (v == null ? '—' : formatVnd(v)) },
    ...(admin
      ? ([
          { field: 'profit', headerName: 'Lãi/ĐVT', width: 95, type: 'number', valueFormatter: (v: number | null) => (v == null ? '—' : formatVnd(v)) },
          { field: 'profitPct', headerName: '% lãi', width: 70, type: 'number', valueFormatter: (v: number | null) => (v == null ? '' : `${v}%`) },
        ] as GridColDef<ProductView>[])
      : []),
    { field: 'wholesalePrice', headerName: 'Giá sỉ', width: 95, type: 'number', valueFormatter: (v: number | null) => (v == null ? '' : formatVnd(v)) },
    { field: 'active', headerName: 'Đang bán', width: 85, type: 'boolean' },
  ];

  return (
    <Box>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }} alignItems="center">
        <TextField size="small" placeholder="Tìm món (không dấu)" value={q} onChange={(e) => setQ(e.target.value)} />
        <TextField select size="small" label="Nhóm" value={group} onChange={(e) => setGroup(e.target.value)} sx={{ width: 140 }}>
          <MenuItem value="">Tất cả</MenuItem>
          {groups.map((g) => (
            <MenuItem key={g} value={g}>
              {g}
            </MenuItem>
          ))}
        </TextField>
        <FormControlLabel control={<Checkbox checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />} label="Cả món ngừng bán" />
        <Box sx={{ flex: 1 }} />
        {admin && (
          <>
            <Button startIcon={<MergeIcon />} onClick={() => setMerging(true)}>
              Ghép món
            </Button>
            <Button startIcon={<PriceIcon />} onClick={() => setBulk(true)}>
              Nhập giá theo ngày
            </Button>
            <Button startIcon={<AddIcon />} variant="contained" onClick={() => setAdding(true)}>
              Thêm món
            </Button>
          </>
        )}
      </Stack>
      <Box sx={{ height: 'calc(100vh - 210px)', minHeight: 400 }}>
        <DataGrid rows={rows} columns={cols} loading={isLoading} density="compact" onRowClick={(p) => setOpen(p.row.id)} disableRowSelectionOnClick />
      </Box>
      {open != null && <ProductDialog id={open} onClose={() => setOpen(null)} />}
      {adding && <NewProductDialog groups={groups} onClose={() => setAdding(false)} />}
      {merging && <MergeDialog products={products} onClose={() => setMerging(false)} />}
      {bulk && <BulkPriceDialog onClose={() => setBulk(false)} />}
    </Box>
  );
}
