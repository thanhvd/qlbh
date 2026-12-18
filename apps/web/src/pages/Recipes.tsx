import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  createFilterOptions,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers';
import { formatDate, formatVnd, IngredientDetail, IngredientView, matches, RecipeInput, RecipeView, todayVN } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { api, errMsg, isAdmin, useMe } from '../api';
import { Empty } from '../components';
import { useProducts } from '../data';
import { useToast } from '../toast';

type Owner = { kind: 'product' | 'ingredient'; id: number; name: string; unit: string };
const ownerPath = (o: Owner) => `/${o.kind === 'product' ? 'products' : 'ingredients'}/${o.id}/recipe`;
const qtyText = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const missingText = (names: string[] = []) => `Chưa tính được giá vốn, thiếu giá: ${names.join(', ')}`;

const useIngredients = () => useQuery({ queryKey: ['ingredients'], queryFn: () => api<IngredientView[]>('/ingredients') });

/** Sau khi sửa nguyên liệu / công thức: làm mới mọi thứ phụ thuộc (realtime cũng làm, đây cho máy đang sửa). */
const useRefresh = () => {
  const qc = useQueryClient();
  return () => ['ingredients', 'ingredient', 'recipe', 'products', 'product', 'prep'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
};

interface LineForm {
  ingredient: IngredientView | null;
  qty: string;
}
type Opt = IngredientView | { create: string };
const filter = createFilterOptions<Opt>({ stringify: (o) => ('create' in o ? o.create : o.name) });

/** Xem / sửa công thức của một món hoặc bán thành phẩm. Nhân viên chỉ xem, không thấy tiền. */
function RecipeDialog({ owner, onClose }: { owner: Owner; onClose: () => void }) {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const qc = useQueryClient();
  const refresh = useRefresh();
  const toast = useToast();
  const key = ['recipe', owner.kind, owner.id];
  const { data: r, isLoading } = useQuery({ queryKey: key, queryFn: () => api<RecipeView | null>(ownerPath(owner)).then((x) => x ?? null) });
  const { data: ingredients = [] } = useIngredients();
  const [edit, setEdit] = useState<{ yieldQty: string; prepNote: string; processNote: string; cookNote: string; lines: LineForm[] } | null>(null);
  const [error, setError] = useState('');

  const startEdit = () =>
    setEdit({
      yieldQty: r ? String(r.yieldQty) : '',
      prepNote: r?.prepNote ?? '',
      processNote: r?.processNote ?? '',
      cookNote: r?.cookNote ?? '',
      lines: r?.lines.length
        ? r.lines.map((l) => ({ ingredient: ingredients.find((i) => i.id === l.ingredientId) ?? null, qty: String(l.qty) }))
        : [{ ingredient: null, qty: '' }],
    });

  const setLine = (idx: number, v: Partial<LineForm>) => edit && setEdit({ ...edit, lines: edit.lines.map((l, i) => (i === idx ? { ...l, ...v } : l)) });

  /** Tạo nhanh nguyên liệu thô ngay trong công thức. */
  const createIngredient = async (idx: number, name: string) => {
    const unit = prompt(`Đơn vị của “${name}” (kg, cây, lít…)`)?.trim();
    if (!unit) return;
    try {
      const i = await api<IngredientDetail>('/ingredients', { body: { name, unit, kind: 'raw' } });
      qc.invalidateQueries({ queryKey: ['ingredients'] });
      setLine(idx, { ingredient: i });
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const save = async () => {
    if (!edit) return;
    setError('');
    const body: RecipeInput = {
      yieldQty: Number(edit.yieldQty),
      prepNote: edit.prepNote,
      processNote: edit.processNote,
      cookNote: edit.cookNote,
      lines: edit.lines.filter((l) => l.ingredient).map((l) => ({ ingredientId: l.ingredient!.id, qty: Number(l.qty) })),
    };
    try {
      qc.setQueryData(key, await api<RecipeView>(ownerPath(owner), { method: 'PUT', body }));
      setEdit(null);
      refresh();
      toast('Đã lưu công thức');
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const remove = async () => {
    if (!confirm(`Bỏ công thức của “${owner.name}”?`)) return;
    try {
      await api(ownerPath(owner), { method: 'DELETE' });
      qc.setQueryData(key, null);
      refresh();
    } catch (e) {
      setError(errMsg(e));
    }
  };

  // groupBy của Autocomplete cần các lựa chọn đã xếp theo nhóm: thô trước, bán thành phẩm sau (trong nhóm giữ thứ tự tên).
  const options: Opt[] = ingredients
    .filter((i) => !(owner.kind === 'ingredient' && i.id === owner.id))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'raw' ? -1 : 1));
  const note = (label: string, text: string | null | undefined) =>
    text && (
      <Box sx={{ mt: 1.5 }}>
        <Typography variant="subtitle2">{label}</Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>{text}</Typography>
      </Box>
    );

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Công thức: {owner.name}</DialogTitle>
      <DialogContent dividers>
        {edit ? (
          <Stack spacing={1.5}>
            <TextField
              label={`1 mẻ ra bao nhiêu ${owner.unit}`}
              type="number"
              value={edit.yieldQty}
              onChange={(e) => setEdit({ ...edit, yieldQty: e.target.value })}
              slotProps={{ htmlInput: { step: 0.001, min: 0 } }}
              sx={{ width: 220 }}
            />
            <Typography variant="subtitle2">Nguyên liệu cho 1 mẻ</Typography>
            {edit.lines.map((l, idx) => (
              <Stack key={idx} direction="row" spacing={1} alignItems="center">
                <Autocomplete<Opt>
                  options={options}
                  value={l.ingredient}
                  filterOptions={(opts, st) => {
                    const found = filter(opts, st);
                    const name = st.inputValue.trim();
                    if (admin && name && !opts.some((o) => !('create' in o) && o.name.toLowerCase() === name.toLowerCase())) found.push({ create: name });
                    return found;
                  }}
                  getOptionLabel={(o) => ('create' in o ? `+ Thêm nguyên liệu “${o.create}”` : o.name)}
                  isOptionEqualToValue={(a, b) => !('create' in a) && !('create' in b) && a.id === b.id}
                  groupBy={(o) => ('create' in o ? '' : o.kind === 'semi' ? 'Bán thành phẩm' : 'Nguyên liệu thô')}
                  onChange={(_, v) => (v && 'create' in v ? createIngredient(idx, v.create) : setLine(idx, { ingredient: v }))}
                  renderInput={(p) => <TextField {...p} label="Nguyên liệu" size="small" />}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label={l.ingredient ? `SL (${l.ingredient.unit})` : 'SL'}
                  type="number"
                  size="small"
                  value={l.qty}
                  onChange={(e) => setLine(idx, { qty: e.target.value })}
                  slotProps={{ htmlInput: { step: 0.001, min: 0 } }}
                  sx={{ width: 130 }}
                />
                <IconButton aria-label="Bỏ dòng" onClick={() => setEdit({ ...edit, lines: edit.lines.filter((_, i) => i !== idx) })}>
                  <DeleteIcon />
                </IconButton>
              </Stack>
            ))}
            <Box>
              <Button startIcon={<AddIcon />} onClick={() => setEdit({ ...edit, lines: [...edit.lines, { ingredient: null, qty: '' }] })}>
                Thêm dòng
              </Button>
            </Box>
            <TextField label="Sơ chế" multiline minRows={2} value={edit.prepNote} onChange={(e) => setEdit({ ...edit, prepNote: e.target.value })} />
            <TextField label="Chế biến" multiline minRows={2} value={edit.processNote} onChange={(e) => setEdit({ ...edit, processNote: e.target.value })} />
            <TextField label="Nấu" multiline minRows={2} value={edit.cookNote} onChange={(e) => setEdit({ ...edit, cookNote: e.target.value })} />
          </Stack>
        ) : isLoading ? null : !r ? (
          <Empty>Chưa có công thức.</Empty>
        ) : (
          <>
            <Typography sx={{ mb: 1 }}>
              1 mẻ ra <b>{qtyText(r.yieldQty)}</b> {owner.unit}
            </Typography>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Nguyên liệu</TableCell>
                    <TableCell align="right">Số lượng</TableCell>
                    {admin && <TableCell align="right">Đơn giá</TableCell>}
                    {admin && <TableCell align="right">Thành tiền</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {r.lines.map((l) => (
                    <TableRow key={l.ingredientId}>
                      <TableCell>
                        {l.name} {l.kind === 'semi' && <Chip size="small" label="BTP" />}
                      </TableCell>
                      <TableCell align="right">
                        {qtyText(l.qty)} {l.unit}
                      </TableCell>
                      {admin && <TableCell align="right">{l.unitCost == null ? '—' : `${formatVnd(l.unitCost)}/${l.unit}`}</TableCell>}
                      {admin && <TableCell align="right">{l.lineCost == null ? '—' : formatVnd(l.lineCost)}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {admin && (
              <Typography sx={{ mt: 1 }} color={r.unitCost == null ? 'warning.main' : undefined} title="Theo giá nguyên liệu hôm nay">
                {r.unitCost == null ? missingText(r.missingCost) : <>Giá vốn: <b>{formatVnd(r.unitCost)}</b>/{owner.unit}</>}
              </Typography>
            )}
            {note('Sơ chế', r.prepNote)}
            {note('Chế biến', r.processNote)}
            {note('Nấu', r.cookNote)}
          </>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        {admin && !edit && r && (
          <Button color="error" onClick={remove}>
            Bỏ công thức
          </Button>
        )}
        {admin && !edit && (
          <Button variant="contained" onClick={startEdit}>
            {r ? 'Sửa công thức' : 'Tạo công thức'}
          </Button>
        )}
        {edit && (
          <Button variant="contained" onClick={save}>
            Lưu
          </Button>
        )}
        <Button onClick={() => (edit ? setEdit(null) : onClose())}>{edit ? 'Huỷ' : 'Đóng'}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Chi tiết nguyên liệu: sửa, giá theo ngày (nguyên liệu thô), xoá; bán thành phẩm mở công thức. */
function IngredientDialog({ id, onClose, openRecipe }: { id: number; onClose: () => void; openRecipe: (o: Owner) => void }) {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const qc = useQueryClient();
  const refresh = useRefresh();
  const { data: i } = useQuery({ queryKey: ['ingredient', id], queryFn: () => api<IngredientDetail>(`/ingredients/${id}`) });
  const [edit, setEdit] = useState<{ name: string; unit: string; note: string; shelfLifeDays: string } | null>(null);
  const [price, setPrice] = useState<{ effectiveFrom: string; unitCost: string } | null>(null);
  const [error, setError] = useState('');

  const run = async (f: () => Promise<IngredientDetail | void>) => {
    setError('');
    try {
      const d = await f();
      if (d) qc.setQueryData(['ingredient', id], d);
      refresh();
      return true;
    } catch (e) {
      setError(errMsg(e));
      return false;
    }
  };

  if (!i) return null;
  const unitChanged = edit && edit.unit.trim() !== i.unit && (i.prices.length > 0 || i.usedIn.length > 0);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {i.name} <Chip size="small" label={i.kind === 'semi' ? 'Bán thành phẩm' : 'Nguyên liệu thô'} />
      </DialogTitle>
      <DialogContent dividers>
        {edit ? (
          <Stack spacing={1.5}>
            <TextField label="Tên" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <TextField label="Đơn vị" value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} sx={{ width: 160 }} />
            {unitChanged && <Alert severity="warning">Nguyên liệu đã có giá hoặc nằm trong công thức: đổi đơn vị không tự đổi giá và số lượng đã nhập.</Alert>}
            <TextField
              label="Hạn dùng (ngày)"
              type="number"
              helperText="Tự điền HSD khi nhập/nấu. Để trống nếu không hết hạn."
              value={edit.shelfLifeDays}
              onChange={(e) => setEdit({ ...edit, shelfLifeDays: e.target.value })}
              slotProps={{ htmlInput: { min: 0, step: 1 } }}
              sx={{ width: 220 }}
            />
            <TextField label="Ghi chú" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
          </Stack>
        ) : (
          <Stack spacing={0.5}>
            <Typography>
              Đơn vị: {i.unit}
              {i.shelfLifeDays != null && ` · hạn dùng ${i.shelfLifeDays} ngày`}
              {admin && i.unitCost !== undefined && ` · giá hiện tại: ${i.unitCost == null ? '—' : `${formatVnd(i.unitCost)}/${i.unit}`}`}
            </Typography>
            {i.note && <Typography color="text.secondary">{i.note}</Typography>}
            <Typography color="text.secondary">Dùng trong: {i.usedIn.length ? i.usedIn.join(', ') : 'chưa có công thức nào'}</Typography>
          </Stack>
        )}

        {!edit && i.kind === 'raw' && admin && (
          <>
            <Typography variant="subtitle2" sx={{ mt: 2 }}>
              Lịch sử giá
            </Typography>
            <List dense>
              {i.prices.map((x) => (
                <ListItem
                  key={x.id}
                  secondaryAction={
                    <IconButton
                      edge="end"
                      aria-label="Xoá mức giá"
                      onClick={() => confirm('Xoá mức giá này?') && run(() => api<IngredientDetail>(`/ingredients/prices/${x.id}`, { method: 'DELETE' }))}
                    >
                      <DeleteIcon />
                    </IconButton>
                  }
                >
                  <ListItemText primary={`${formatDate(x.effectiveFrom)} · ${formatVnd(x.unitCost)}/${i.unit}`} />
                </ListItem>
              ))}
              {!i.prices.length && <ListItem>Chưa có giá.</ListItem>}
            </List>
            {price && (
              <Stack direction="row" spacing={1}>
                <DatePicker
                  label="Áp dụng từ"
                  value={dayjs(price.effectiveFrom)}
                  onChange={(v) => v && setPrice({ ...price, effectiveFrom: v.format('YYYY-MM-DD') })}
                  format="DD/MM/YYYY"
                />
                <TextField label={`Giá (đ/${i.unit})`} type="number" value={price.unitCost} onChange={(e) => setPrice({ ...price, unitCost: e.target.value })} autoFocus />
              </Stack>
            )}
          </>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        {i.kind === 'semi' && !edit && (
          <Button onClick={() => openRecipe({ kind: 'ingredient', id, name: i.name, unit: i.unit })}>{i.hasRecipe ? 'Xem công thức' : 'Công thức'}</Button>
        )}
        {admin && !edit && !price && (
          <>
            <Button
              color="error"
              onClick={async () => confirm(`Xoá nguyên liệu “${i.name}”?`) && (await run(() => api(`/ingredients/${id}`, { method: 'DELETE' }))) && onClose()}
            >
              Xoá
            </Button>
            <Button onClick={() => setEdit({ name: i.name, unit: i.unit, note: i.note ?? '', shelfLifeDays: i.shelfLifeDays == null ? '' : String(i.shelfLifeDays) })}>Sửa</Button>
            {i.kind === 'raw' && (
              <Button variant="contained" onClick={() => setPrice({ effectiveFrom: todayVN(), unitCost: '' })}>
                Thêm giá
              </Button>
            )}
          </>
        )}
        {edit && (
          <Button variant="contained" onClick={async () => (await run(() => api<IngredientDetail>(`/ingredients/${id}`, {
                    method: 'PATCH',
                    body: { ...edit, shelfLifeDays: edit.shelfLifeDays === '' ? null : Number(edit.shelfLifeDays) },
                  }))) && setEdit(null)}>
            Lưu
          </Button>
        )}
        {price && (
          <Button
            variant="contained"
            onClick={async () =>
              (await run(() => api<IngredientDetail>(`/ingredients/${id}/prices`, { body: { effectiveFrom: price.effectiveFrom, unitCost: Number(price.unitCost) } }))) && setPrice(null)
            }
          >
            Lưu giá
          </Button>
        )}
        <Button onClick={() => (edit ? setEdit(null) : price ? setPrice(null) : onClose())}>{edit || price ? 'Huỷ' : 'Đóng'}</Button>
      </DialogActions>
    </Dialog>
  );
}

function NewIngredientDialog({ onClose }: { onClose: () => void }) {
  const refresh = useRefresh();
  const [f, setF] = useState({ name: '', unit: '', kind: 'raw' as 'raw' | 'semi' });
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await api('/ingredients', { body: f });
      refresh();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Thêm nguyên liệu</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          <TextField label="Tên" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
          <TextField label="Đơn vị (kg, cây, lít…)" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
          <TextField select label="Loại (không đổi được sau khi tạo)" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as 'raw' | 'semi' })}>
            <MenuItem value="raw">Nguyên liệu thô (mua về, có giá)</MenuItem>
            <MenuItem value="semi">Bán thành phẩm (tự làm, có công thức)</MenuItem>
          </TextField>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" onClick={save} disabled={!f.name.trim() || !f.unit.trim()}>
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function RecipesPage() {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const [tab, setTab] = useState<'products' | 'ingredients'>('products');
  const [q, setQ] = useState('');
  const { data: products = [] } = useProducts();
  const { data: ingredients = [] } = useIngredients();
  const [recipe, setRecipe] = useState<Owner | null>(null);
  const [ingredient, setIngredient] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1, flexWrap: 'wrap' }} useFlexGap>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab value="products" label="Món" />
          <Tab value="ingredients" label="Nguyên liệu" />
        </Tabs>
        <TextField size="small" placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: 1, minWidth: 160 }} />
        {admin && tab === 'ingredients' && (
          <Button startIcon={<AddIcon />} variant="contained" onClick={() => setAdding(true)}>
            Thêm nguyên liệu
          </Button>
        )}
      </Stack>

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          {tab === 'products' ? (
            <TableBody>
              {products
                .filter((p) => matches(p.name, q))
                .map((p) => (
                  <TableRow key={p.id} hover sx={{ cursor: 'pointer' }} onClick={() => setRecipe({ kind: 'product', id: p.id, name: p.name, unit: p.unit })}>
                    <TableCell>{p.name}</TableCell>
                    <TableCell>{p.unit}</TableCell>
                    <TableCell align="right">{!p.hasRecipe && <Chip size="small" color="warning" variant="outlined" label="Chưa có công thức" />}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          ) : (
            <>
              <TableHead>
                <TableRow>
                  <TableCell>Nguyên liệu</TableCell>
                  <TableCell>Loại</TableCell>
                  <TableCell>Đơn vị</TableCell>
                  {admin && <TableCell align="right">Giá hiện tại</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {ingredients
                  .filter((i) => matches(i.name, q))
                  .map((i) => (
                    <TableRow key={i.id} hover sx={{ cursor: 'pointer' }} onClick={() => setIngredient(i.id)}>
                      <TableCell>
                        {i.name}
                        {i.note && (
                          <Typography variant="caption" component="div" color="text.secondary">
                            {i.note}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        {i.kind === 'semi' ? 'Bán thành phẩm' : 'Thô'}
                        {i.kind === 'semi' && !i.hasRecipe && <Chip size="small" color="warning" variant="outlined" label="Chưa có công thức" sx={{ ml: 1 }} />}
                      </TableCell>
                      <TableCell>{i.unit}</TableCell>
                      {admin && <TableCell align="right">{i.unitCost == null ? '—' : `${formatVnd(i.unitCost)}/${i.unit}`}</TableCell>}
                    </TableRow>
                  ))}
                {!ingredients.length && (
                  <TableRow>
                    <TableCell colSpan={4}>Chưa có nguyên liệu.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </>
          )}
        </Table>
      </TableContainer>

      {recipe && <RecipeDialog owner={recipe} onClose={() => setRecipe(null)} />}
      {ingredient != null && <IngredientDialog id={ingredient} onClose={() => setIngredient(null)} openRecipe={setRecipe} />}
      {adding && <NewIngredientDialog onClose={() => setAdding(false)} />}
    </Box>
  );
}
