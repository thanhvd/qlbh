import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Close';
import MergeIcon from '@mui/icons-material/MergeType';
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
  MenuItem,
  Stack,
  TextField,
} from '@mui/material';
import { DataGrid, GridColDef } from '@mui/x-data-grid';
import { CustomerView, customerSearchText, matches, slotLabel, splitRoomLocation } from '@qlbh/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errMsg, isAdmin, useMe } from '../api';
import { useConfig, useCustomers } from '../data';

const TYPES = { resident: 'Cư dân', company: 'Công ty', shop: 'Shop', other: 'Ngoài' };

function CustomerDialog({ c, onClose }: { c: Partial<CustomerView>; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: config } = useConfig();
  const [f, setF] = useState({ ...c, aliasesText: (c.aliases ?? []).join(', ') });
  const [extra, setExtra] = useState((c.addresses ?? []).map((a) => ({ locationCode: a.locationCode, room: a.room ?? '' })));
  const [error, setError] = useState('');
  const setAddr = (i: number, a: { locationCode: string; room: string }) => setExtra(extra.map((x, j) => (j === i ? a : x)));
  const setAddrRoom = (i: number, v: string) => {
    const split = splitRoomLocation(v);
    setAddr(i, split ? { locationCode: split.location, room: split.room } : { ...extra[i], room: v });
  };
  const save = async () => {
    const { aliasesText, id, ...rest } = f;
    const body = {
      name: rest.name,
      aliases: aliasesText.split(',').map((s) => s.trim()).filter(Boolean),
      phone: rest.phone || null,
      type: rest.type ?? 'resident',
      locationCode: rest.locationCode || null,
      room: rest.room || null,
      priceTier: rest.priceTier ?? 'retail',
      pickup: !!rest.pickup,
      note: rest.note || null,
      archived: !!rest.archived,
      addresses: extra.filter((a) => a.locationCode || a.room.trim()).map((a) => ({ locationCode: a.locationCode || null, room: a.room || null })),
    };
    try {
      await api(id ? `/customers/${id}` : '/customers', { method: id ? 'PATCH' : 'POST', body });
      qc.invalidateQueries({ queryKey: ['customers'] });
      onClose();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{c.id ? c.name : 'Khách mới'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          <TextField label="Tên hiển thị" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <TextField label="Tên gọi khác (cách nhau dấu phẩy)" value={f.aliasesText} onChange={(e) => setF({ ...f, aliasesText: e.target.value })} />
          <Stack direction="row" spacing={1}>
            <TextField label="SĐT" value={f.phone ?? ''} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} sx={{ flex: 1 }} />
            <TextField select label="Loại" value={f.type ?? 'resident'} onChange={(e) => setF({ ...f, type: e.target.value as CustomerView['type'] })} sx={{ width: 130 }}>
              {Object.entries(TYPES).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Stack direction="row" spacing={1}>
            <TextField select label="Tòa" value={f.locationCode ?? ''} onChange={(e) => setF({ ...f, locationCode: e.target.value })} sx={{ width: 120 }}>
              <MenuItem value="">—</MenuItem>
              {config?.locations.map((l) => (
                <MenuItem key={l.code} value={l.code}>
                  {l.code}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Phòng" value={f.room ?? ''} onChange={(e) => setF({ ...f, room: e.target.value })} sx={{ width: 110 }} />
            <TextField label="Ca hay dùng" value={f.defaultSlot == null ? '—' : slotLabel(f.defaultSlot)} helperText="Tính từ đơn" slotProps={{ input: { readOnly: true } }} sx={{ flex: 1 }} />
          </Stack>
          {extra.map((a, i) => (
            <Stack key={i} direction="row" spacing={1} alignItems="center">
              <TextField select size="small" label="Tòa khác" value={a.locationCode} onChange={(e) => setAddr(i, { ...a, locationCode: e.target.value })} sx={{ width: 120 }}>
                <MenuItem value="">—</MenuItem>
                {config?.locations.map((l) => (
                  <MenuItem key={l.code} value={l.code}>
                    {l.code}
                  </MenuItem>
                ))}
              </TextField>
              <TextField size="small" label="Phòng" value={a.room} onChange={(e) => setAddrRoom(i, e.target.value)} sx={{ width: 110 }} />
              <IconButton aria-label="Xoá địa chỉ" onClick={() => setExtra(extra.filter((_, j) => j !== i))}>
                <DeleteIcon />
              </IconButton>
            </Stack>
          ))}
          <Box>
            <Button size="small" startIcon={<AddIcon />} onClick={() => setExtra([...extra, { locationCode: '', room: '' }])}>
              Địa chỉ khác
            </Button>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField select label="Mức giá" value={f.priceTier ?? 'retail'} onChange={(e) => setF({ ...f, priceTier: e.target.value as CustomerView['priceTier'] })} sx={{ width: 120 }}>
              <MenuItem value="retail">Lẻ</MenuItem>
              <MenuItem value="wholesale">Sỉ</MenuItem>
            </TextField>
            <FormControlLabel control={<Checkbox checked={!!f.pickup} onChange={(e) => setF({ ...f, pickup: e.target.checked })} />} label="Tự đến lấy (không xếp ship)" />
          </Stack>
          <TextField label="Ghi chú" value={f.note ?? ''} onChange={(e) => setF({ ...f, note: e.target.value })} />
          {c.id && <FormControlLabel control={<Checkbox checked={!!f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} />} label="Lưu trữ (ẩn khỏi ô chọn khách)" />}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" onClick={save} disabled={!f.name}>
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function MergeDialog({ customers, onClose }: { customers: CustomerView[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [keep, setKeep] = useState<CustomerView | null>(null);
  const [merge, setMerge] = useState<CustomerView | null>(null);
  const [error, setError] = useState('');
  const label = (c: CustomerView) => `${c.name} – ${c.locationCode ?? ''}/${c.room ?? ''}`;
  const save = async () => {
    try {
      await api('/customers/merge', { body: { keepId: keep!.id, mergeId: merge!.id } });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      onClose();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Ghép khách trùng</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Autocomplete options={customers} getOptionLabel={label} value={keep} onChange={(_, v) => setKeep(v)} renderInput={(p) => <TextField {...p} label="Khách giữ lại" />} />
          <Autocomplete
            options={customers.filter((c) => c.id !== keep?.id)}
            getOptionLabel={label}
            value={merge}
            onChange={(_, v) => setMerge(v)}
            renderInput={(p) => <TextField {...p} label="Khách bị gộp (tên thành tên gọi khác)" />}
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

export function CustomersPage() {
  const { data: me } = useMe();
  const { data: customers = [], isLoading } = useCustomers();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Partial<CustomerView> | null>(null);
  const [merging, setMerging] = useState(false);
  const rows = customers.filter((c) => !q || matches(customerSearchText(c), q));
  const cols: GridColDef<CustomerView>[] = [
    { field: 'name', headerName: 'Tên', flex: 1.5, minWidth: 130 },
    { field: 'locationCode', headerName: 'Tòa', width: 70 },
    { field: 'room', headerName: 'Phòng', width: 80 },
    { field: 'phone', headerName: 'SĐT', width: 115 },
    { field: 'aliases', headerName: 'Tên khác', flex: 1, minWidth: 110, valueFormatter: (v: string[]) => v.join(', ') },
    { field: 'type', headerName: 'Loại', width: 90, valueFormatter: (v: keyof typeof TYPES) => TYPES[v] },
    { field: 'priceTier', headerName: 'Giá', width: 60, valueFormatter: (v: string) => (v === 'wholesale' ? 'Sỉ' : 'Lẻ') },
    { field: 'defaultSlot', headerName: 'Ca', width: 70, valueFormatter: (v: number | null) => (v == null ? '' : slotLabel(v)) },
  ];
  return (
    <Box>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
        <TextField size="small" placeholder="Tìm tên, phòng, SĐT" value={q} onChange={(e) => setQ(e.target.value)} />
        <Box sx={{ flex: 1 }} />
        {isAdmin(me) && (
          <Button startIcon={<MergeIcon />} onClick={() => setMerging(true)}>
            Ghép khách
          </Button>
        )}
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen({})}>
          Thêm khách
        </Button>
      </Stack>
      <Box sx={{ height: 'calc(100vh - 210px)', minHeight: 400 }}>
        <DataGrid rows={rows} columns={cols} loading={isLoading} density="compact" onRowClick={(p) => setOpen(p.row)} disableRowSelectionOnClick />
      </Box>
      {open && <CustomerDialog c={open} onClose={() => setOpen(null)} />}
      {merging && <MergeDialog customers={customers} onClose={() => setMerging(false)} />}
    </Box>
  );
}
