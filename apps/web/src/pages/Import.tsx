import UploadIcon from '@mui/icons-material/UploadFile';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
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
import { formatDate, formatVnd } from '@qlbh/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errMsg } from '../api';

type FileKey = 'prices' | 'orders' | 'debts';
interface ProductRow {
  sourceName: string;
  baseName: string;
  tier: 'retail' | 'wholesale';
  effectiveFrom: string;
  price: number | null;
  profit: number | null;
  source: 'prices' | 'orders';
  exists: boolean;
}
interface MergeGroup {
  locationCode: string | null;
  room: string;
  keep: string;
  merge: string[];
  names: { name: string; orders: number }[];
}
interface Preview {
  dateFormat: Record<string, string | null>;
  moneyMultiplier: Record<string, number | null>;
  counts: Record<string, number>;
  products: ProductRow[];
  customerMerges: MergeGroup[];
  newLocations: string[];
  warnings: { file: string; row: number; message: string }[];
}
interface CommitResult {
  products: number;
  prices: number;
  pricesUpdated: number;
  customers: number;
  orders: number;
  kept: number;
  keptOrders: { file: string; row: number; message: string }[];
  reminders: number;
  locations: number;
  reconciliation: {
    ok: boolean;
    days: { date: string; sheetRevenue: number; dbRevenue: number; sheetProfit: number; dbProfit: number; diff: number; profitDiff: number }[];
    owing?: { expected: number; actual: number };
  };
}

const FILES: [FileKey, string][] = [
  ['prices', 'BẢNG GIÁ'],
  ['orders', 'SỔ ĐƠN'],
  ['debts', 'THU NỢ'],
];

export function ImportPage() {
  const qc = useQueryClient();
  const [files, setFiles] = useState<Partial<Record<FileKey, File>>>({});
  const [dateFormat, setDateFormat] = useState('');
  const [multiplier, setMultiplier] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [merges, setMerges] = useState<(MergeGroup & { accept: boolean })[]>([]);
  const [owing, setOwing] = useState('');
  const [result, setResult] = useState<CommitResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const form = (decisions?: object) => {
    const f = new FormData();
    for (const [k] of FILES) if (files[k]) f.append(k, files[k]!);
    if (dateFormat) f.append('dateFormat', dateFormat);
    if (multiplier) f.append('moneyMultiplier', multiplier);
    if (decisions) f.append('decisions', JSON.stringify(decisions));
    return f;
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const doPreview = () =>
    run(async () => {
      const p = await api<Preview>('/import/preview', { form: form() });
      setPreview(p);
      setProducts(p.products);
      setMerges(p.customerMerges.map((m) => ({ ...m, accept: true })));
      setResult(null);
    });

  const doCommit = () =>
    run(async () => {
      if (!confirm('Nhập dữ liệu vào app? Chạy lại nhiều lần vẫn an toàn (không tạo trùng).')) return;
      const r = await api<CommitResult>('/import/commit', {
        form: form({
          productMap: products.map(({ sourceName, baseName, tier, effectiveFrom }) => ({ sourceName, baseName, tier, effectiveFrom })),
          customerMerges: merges.filter((m) => m.accept).map(({ keep, merge, locationCode, room }) => ({ keep, merge, locationCode, room })),
          ...(owing ? { expectedTotalOwing: Number(owing) } : {}),
        }),
      });
      setResult(r);
      qc.invalidateQueries();
    });

  const setProduct = (i: number, patch: Partial<ProductRow>) => setProducts(products.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Xuất từng sheet ra CSV (Tệp → Tải xuống → CSV) rồi chọn ở đây. Bấm “Đọc thử” để duyệt bảng ghép món và gộp khách trước khi nhập.
      </Typography>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.5, mb: 2 }} alignItems="center">
        {FILES.map(([k, label]) => (
          <Button key={k} component="label" variant={files[k] ? 'contained' : 'outlined'} startIcon={<UploadIcon />}>
            {files[k] ? `${label}: ${files[k]!.name}` : label}
            <input hidden type="file" accept=".csv,text/csv" onChange={(e) => setFiles({ ...files, [k]: e.target.files?.[0] })} />
          </Button>
        ))}
        <TextField select size="small" label="Kiểu ngày" value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} sx={{ width: 150 }}>
          <MenuItem value="">Tự nhận</MenuItem>
          <MenuItem value="dmy">ngày/tháng/năm</MenuItem>
          <MenuItem value="mdy">tháng/ngày/năm (US)</MenuItem>
        </TextField>
        <TextField select size="small" label="Đơn vị tiền" value={multiplier} onChange={(e) => setMultiplier(e.target.value)} sx={{ width: 150 }}>
          <MenuItem value="">Tự nhận</MenuItem>
          <MenuItem value="1">đồng</MenuItem>
          <MenuItem value="1000">nghìn đồng</MenuItem>
        </TextField>
        <Button variant="contained" onClick={doPreview} disabled={busy || !Object.values(files).some(Boolean)}>
          Đọc thử
        </Button>
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {preview && (
        <Stack spacing={2}>
          <Alert severity="info">
            Ngày: {Object.entries(preview.dateFormat).map(([k, v]) => `${k} ${v ?? '—'}`).join(', ')} · Hệ số tiền:{' '}
            {Object.entries(preview.moneyMultiplier).map(([k, v]) => `${k} ×${v ?? '—'}`).join(', ')} ·{' '}
            {Object.entries(preview.counts).map(([k, v]) => `${k} ${v}`).join(' · ')}
            {preview.newLocations.length > 0 && ` · Điểm giao mới (20 phút, Xa): ${preview.newLocations.join(', ')}`}
          </Alert>
          {preview.warnings.length > 0 && (
            <Alert severity="warning">
              <Typography variant="body2" fontWeight={600}>
                {preview.warnings.length} dòng cần xem lại:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2, maxHeight: 160, overflow: 'auto' }}>
                {preview.warnings.map((w, i) => (
                  <li key={i}>
                    {w.file} dòng {w.row}: {w.message}
                  </li>
                ))}
              </Box>
            </Alert>
          )}

          <Typography variant="h6">Bảng ghép món ({products.length})</Typography>
          <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 420 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>Tên trong sheet</TableCell>
                  <TableCell>Món gốc</TableCell>
                  <TableCell>Mức</TableCell>
                  <TableCell>Áp dụng từ</TableCell>
                  <TableCell align="right">Giá</TableCell>
                  <TableCell align="right">Lãi</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {products.map((p, i) => (
                  <TableRow key={p.sourceName + i}>
                    <TableCell>{p.sourceName}</TableCell>
                    <TableCell>
                      <TextField variant="standard" value={p.baseName} onChange={(e) => setProduct(i, { baseName: e.target.value })} />
                      {p.exists && <Chip size="small" label="đã có" sx={{ ml: 0.5 }} />}
                    </TableCell>
                    <TableCell>
                      <TextField select variant="standard" value={p.tier} onChange={(e) => setProduct(i, { tier: e.target.value as ProductRow['tier'] })}>
                        <MenuItem value="retail">Lẻ</MenuItem>
                        <MenuItem value="wholesale">Sỉ</MenuItem>
                      </TextField>
                    </TableCell>
                    <TableCell>
                      <TextField variant="standard" type="date" value={p.effectiveFrom} onChange={(e) => setProduct(i, { effectiveFrom: e.target.value })} />
                    </TableCell>
                    <TableCell align="right">{p.price == null ? '—' : formatVnd(p.price)}</TableCell>
                    <TableCell align="right">{p.profit == null ? '—' : formatVnd(p.profit)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          {merges.length > 0 && (
            <>
              <Typography variant="h6">Gợi ý gộp khách ({merges.length})</Typography>
              {merges.map((m, i) => (
                <Paper key={i} variant="outlined" sx={{ p: 1 }}>
                  <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap' }}>
                    <Checkbox checked={m.accept} onChange={(e) => setMerges(merges.map((x, j) => (j === i ? { ...x, accept: e.target.checked } : x)))} />
                    <Typography>
                      {m.locationCode}/{m.room}:
                    </Typography>
                    <TextField
                      select
                      size="small"
                      label="Giữ tên"
                      value={m.keep}
                      onChange={(e) =>
                        setMerges(merges.map((x, j) => (j === i ? { ...x, keep: e.target.value, merge: x.names.map((n) => n.name).filter((n) => n !== e.target.value) } : x)))
                      }
                    >
                      {m.names.map((n) => (
                        <MenuItem key={n.name} value={n.name}>
                          {n.name} ({n.orders} đơn)
                        </MenuItem>
                      ))}
                    </TextField>
                    <Typography variant="body2" color="text.secondary">
                      tên khác: {m.merge.join(', ')}
                    </Typography>
                  </Stack>
                </Paper>
              ))}
            </>
          )}

          <Stack direction="row" spacing={1} alignItems="center">
            <TextField size="small" label="Tổng còn nợ trên THU NỢ (để đối chiếu)" type="number" value={owing} onChange={(e) => setOwing(e.target.value)} sx={{ width: 300 }} />
            <Button variant="contained" color="success" onClick={doCommit} disabled={busy}>
              Nhập vào app
            </Button>
          </Stack>
        </Stack>
      )}

      {result && (
        <Box sx={{ mt: 3 }}>
          <Alert severity={result.reconciliation.ok ? 'success' : 'error'} sx={{ mb: 1 }}>
            {result.reconciliation.ok ? 'Đối chiếu khớp 100%.' : 'Đối chiếu CÓ SAI LỆCH — xem các dòng tô đỏ.'} Món mới {result.products}, giá mới {result.prices}, giá cập nhật{' '}
            {result.pricesUpdated}, khách mới {result.customers}, đơn {result.orders}, đơn giữ bản app {result.kept}, lần nhắc {result.reminders}, điểm giao mới{' '}
            {result.locations}.
            {result.reconciliation.owing &&
              ` Còn nợ: sheet ${formatVnd(result.reconciliation.owing.expected)} / app ${formatVnd(result.reconciliation.owing.actual)}.`}
          </Alert>
          {result.kept > 0 && (
            <Alert severity="warning" sx={{ mb: 1 }}>
              <Box component="ul" sx={{ m: 0, pl: 2, maxHeight: 160, overflow: 'auto' }}>
                {result.keptOrders.map((w, i) => (
                  <li key={i}>
                    {w.file} dòng {w.row}: {w.message}
                  </li>
                ))}
              </Box>
            </Alert>
          )}
          <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 420 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>Ngày</TableCell>
                  <TableCell align="right">Doanh thu sheet</TableCell>
                  <TableCell align="right">Doanh thu app</TableCell>
                  <TableCell align="right">Lãi sheet</TableCell>
                  <TableCell align="right">Lãi app</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {result.reconciliation.days.map((d) => (
                  <TableRow key={d.date} sx={{ bgcolor: d.diff || d.profitDiff ? '#ffebee' : undefined }}>
                    <TableCell>{formatDate(d.date)}</TableCell>
                    <TableCell align="right">{formatVnd(d.sheetRevenue)}</TableCell>
                    <TableCell align="right">{formatVnd(d.dbRevenue)}</TableCell>
                    <TableCell align="right">{formatVnd(d.sheetProfit)}</TableCell>
                    <TableCell align="right">{formatVnd(d.dbProfit)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      )}
    </Box>
  );
}
