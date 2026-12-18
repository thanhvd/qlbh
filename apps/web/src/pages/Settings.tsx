import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { BankAccount, DispatchSettings, LocationView, minutesToHHMM, Role, shortLabelOf, ShipperView, SlotView, slotLabel, UserView } from '@qlbh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactNode, useEffect, useState } from 'react';
import { api, errMsg } from '../api';
import { useConfig } from '../data';
import { useToast } from '../toast';

const toMin = (hhmm: string) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);

function Section({ title, children, defaultExpanded }: { title: string; children: ReactNode; defaultExpanded?: boolean }) {
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography fontWeight={600}>{title}</Typography>
      </AccordionSummary>
      <AccordionDetails>{children}</AccordionDetails>
    </Accordion>
  );
}

function useSaver() {
  const qc = useQueryClient();
  const toast = useToast();
  return async (fn: () => Promise<unknown>, msg = 'Đã lưu') => {
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ['config'] });
      qc.invalidateQueries({ queryKey: ['users'] });
      toast(msg);
      return true;
    } catch (e) {
      toast({ message: errMsg(e), severity: 'error' });
      return false;
    }
  };
}

function Locations({ items }: { items: LocationView[] }) {
  const save = useSaver();
  const [rows, setRows] = useState(items);
  useEffect(() => setRows(items), [items]);
  const set = (i: number, patch: Partial<LocationView>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Stack spacing={1}>
      <Typography variant="body2" color="text.secondary">
        Phút/đơn tính từ nhà. Xa: chia cho người ưu tiên trước; Gần: chia cho người đang ít việc.
      </Typography>
      {rows.map((l, i) => (
        <Stack key={i} direction="row" spacing={1} alignItems="center">
          <TextField size="small" label="Mã" value={l.code} onChange={(e) => set(i, { code: e.target.value })} sx={{ width: 90 }} />
          <TextField size="small" label="Tên" value={l.name} onChange={(e) => set(i, { name: e.target.value })} sx={{ flex: 1 }} />
          <TextField size="small" label="Phút" type="number" value={l.minutes} onChange={(e) => set(i, { minutes: Number(e.target.value) })} sx={{ width: 80 }} />
          <TextField select size="small" value={l.far ? 'far' : 'near'} onChange={(e) => set(i, { far: e.target.value === 'far' })} sx={{ width: 90 }}>
            <MenuItem value="far">Xa</MenuItem>
            <MenuItem value="near">Gần</MenuItem>
          </TextField>
          <IconButton
            aria-label="Xoá"
            onClick={async () => {
              if (!items.some((x) => x.code === l.code)) return setRows(rows.filter((_, j) => j !== i));
              if (confirm(`Xoá ${l.code}?`)) await save(() => api(`/config/locations/${encodeURIComponent(l.code)}`, { method: 'DELETE' }));
            }}
          >
            <DeleteIcon />
          </IconButton>
        </Stack>
      ))}
      <Stack direction="row" spacing={1}>
        <Button startIcon={<AddIcon />} onClick={() => setRows([...rows, { code: '', name: '', minutes: 20, far: true, sortOrder: rows.length + 1 }])}>
          Thêm điểm giao
        </Button>
        <Button variant="contained" onClick={() => save(() => api('/config/locations', { method: 'PUT', body: { items: rows.map((r, i) => ({ ...r, sortOrder: i + 1 })) } }))}>
          Lưu
        </Button>
      </Stack>
    </Stack>
  );
}

function Slots({ items }: { items: SlotView[] }) {
  const save = useSaver();
  const [rows, setRows] = useState(items);
  const [time, setTime] = useState('');
  useEffect(() => setRows(items), [items]);
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
        {rows.map((s) => (
          <Chip
            key={s.minutes}
            label={`${slotLabel(s.minutes)}${s.evening ? ' (tối)' : ''}`}
            variant={s.active ? 'filled' : 'outlined'}
            onClick={() => setRows(rows.map((x) => (x.minutes === s.minutes ? { ...x, active: !x.active } : x)))}
            onDelete={() => setRows(rows.filter((x) => x.minutes !== s.minutes))}
          />
        ))}
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Bấm vào ca để bật/tắt hiển thị khi nhập đơn; × để xoá.
      </Typography>
      <Stack direction="row" spacing={1}>
        <TextField size="small" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        <Button
          disabled={!time}
          onClick={() => {
            const m = toMin(time)!;
            if (!rows.some((r) => r.minutes === m)) setRows([...rows, { minutes: m, evening: m >= 900, active: true }].sort((a, b) => a.minutes - b.minutes));
            setTime('');
          }}
        >
          Thêm ca
        </Button>
        <Button variant="contained" onClick={() => save(() => api('/config/slots', { method: 'PUT', body: { items: rows } }))}>
          Lưu
        </Button>
      </Stack>
    </Stack>
  );
}

function Shippers({ items, users }: { items: ShipperView[]; users: UserView[] }) {
  const save = useSaver();
  const [rows, setRows] = useState<Partial<ShipperView>[]>(items);
  useEffect(() => setRows(items), [items]);
  const set = (i: number, patch: Partial<ShipperView>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        Thứ tự ưu tiên nhỏ = được giao trước. Để trống cả hai giờ = nhận mọi ca. Ví dụ Lâm: nhận ca trước 06:30 hoặc từ 19:30.
      </Typography>
      {rows.map((s, i) => (
        <Stack key={s.id ?? `new${i}`} direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          <TextField size="small" label="Tên" value={s.name ?? ''} onChange={(e) => set(i, { name: e.target.value })} sx={{ width: 110 }} />
          <TextField size="small" label="Ưu tiên" type="number" value={s.priority ?? ''} onChange={(e) => set(i, { priority: Number(e.target.value) })} sx={{ width: 80 }} />
          <TextField
            size="small"
            label="Nhãn in bill"
            value={s.shortLabel ?? ''}
            placeholder={s.name ? shortLabelOf({ name: s.name }) : ''}
            onChange={(e) => set(i, { shortLabel: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ width: 90 }}
          />
          <TextField
            size="small"
            label="Nhận ca trước"
            type="time"
            value={s.acceptBefore != null ? minutesToHHMM(s.acceptBefore) : ''}
            onChange={(e) => set(i, { acceptBefore: toMin(e.target.value) })}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ width: 130 }}
          />
          <TextField
            size="small"
            label="Nhận ca từ"
            type="time"
            value={s.acceptFrom != null ? minutesToHHMM(s.acceptFrom) : ''}
            onChange={(e) => set(i, { acceptFrom: toMin(e.target.value) })}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ width: 130 }}
          />
          <TextField size="small" label="Màu" type="color" value={s.color ?? '#1976d2'} onChange={(e) => set(i, { color: e.target.value })} sx={{ width: 70 }} />
          <TextField select size="small" label="Tài khoản" value={s.userId ?? ''} onChange={(e) => set(i, { userId: e.target.value === '' ? null : Number(e.target.value) })} sx={{ width: 130 }}>
            <MenuItem value="">—</MenuItem>
            {users.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.name}
              </MenuItem>
            ))}
          </TextField>
          <FormControlLabel control={<Checkbox checked={s.active ?? true} onChange={(e) => set(i, { active: e.target.checked })} />} label="Hoạt động" />
          <Button
            variant="contained"
            size="small"
            onClick={() =>
              save(() =>
                api('/config/shippers', {
                  body: {
                    id: s.id,
                    name: s.name,
                    priority: s.priority,
                    acceptBefore: s.acceptBefore ?? null,
                    acceptFrom: s.acceptFrom ?? null,
                    active: s.active ?? true,
                    color: s.color,
                    userId: s.userId ?? null,
                    shortLabel: s.shortLabel ?? null,
                  },
                }),
              )
            }
          >
            Lưu
          </Button>
        </Stack>
      ))}
      <Box>
        <Button startIcon={<AddIcon />} onClick={() => setRows([...rows, { name: '', priority: rows.length + 1, active: true, color: '#6d4c41' }])}>
          Thêm người ship
        </Button>
      </Box>
    </Stack>
  );
}

function Shop() {
  const save = useSaver();
  const { data } = useQuery({ queryKey: ['config', 'shop'], queryFn: () => api<{ name: string }>('/config/shop') });
  const [name, setName] = useState('');
  useEffect(() => setName(data?.name ?? ''), [data]);
  return (
    <Stack direction="row" spacing={1}>
      <TextField size="small" label="Tên shop (FB Shop)" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 60 } }} sx={{ flex: 1, maxWidth: 360 }} />
      <Button variant="contained" onClick={() => save(() => api('/config/shop', { method: 'PUT', body: { name } }))}>
        Lưu
      </Button>
    </Stack>
  );
}

const BANK_FIELDS: [keyof BankAccount, string, number][] = [
  ['bin', 'BIN ngân hàng (6 số)', 130],
  ['bankName', 'Tên ngân hàng in bill', 160],
  ['accountNo', 'Số tài khoản', 160],
  ['accountName', 'Tên chủ tài khoản', 200],
];

function Bank() {
  const save = useSaver();
  const { data, dataUpdatedAt } = useQuery({ queryKey: ['config', 'bank'], queryFn: async () => (await api<BankAccount | null>('/config/bank')) ?? null }); // chưa lưu: body rỗng
  const [f, setF] = useState<BankAccount>({ bin: '', bankName: '', accountNo: '', accountName: '' });
  useEffect(() => setF(data ?? { bin: '970423', bankName: 'TPBank', accountNo: '', accountName: '' }), [data]);
  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        In QR VietQR trên bill: bill có đơn là QR động (số tiền + nội dung có mã đơn), bill trống là QR tĩnh. Chưa lưu thì bill không có QR. BIN TPBank là 970423.
      </Typography>
      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1.5 }}>
        {BANK_FIELDS.map(([k, label, width]) => (
          <TextField key={k} size="small" label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} sx={{ width }} />
        ))}
        <Button variant="contained" onClick={() => save(() => api('/config/bank', { method: 'PUT', body: f }))}>
          Lưu
        </Button>
      </Stack>
      {data && (
        <Stack direction="row" spacing={2} alignItems="center">
          <img src={`/api/config/bank/qr.svg?v=${dataUpdatedAt}`} alt="QR tĩnh xem trước" width={160} height={160} />
          <Typography variant="body2">
            <b>
              {data.bankName}: {data.accountNo}
            </b>
            <br />
            {data.accountName}
            <br />
            Quét thử bằng app ngân hàng: phải ra đúng tài khoản này.
          </Typography>
        </Stack>
      )}
    </Stack>
  );
}

const PARAMS: [keyof DispatchSettings, string][] = [
  ['mergeWindow', 'Gộp ca (phút)'],
  ['sameBuildingDiscount', 'Bớt cùng tòa (phút)'],
  ['minMinutes', 'Tối thiểu sau khi bớt'],
  ['returnHome', 'Quay về nhà (phút)'],
  ['defaultMinutes', 'Tòa chưa khai báo (phút)'],
  ['maxPerTrip', 'Trần 1 lượt (phút)'],
  ['maxConcurrent', 'Số người ship cùng lúc'],
];

function DispatchParams({ value }: { value: DispatchSettings }) {
  const save = useSaver();
  const [f, setF] = useState(value);
  useEffect(() => setF(value), [value]);
  return (
    <Stack spacing={1.5}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' }, gap: 1.5 }}>
        {PARAMS.map(([k, label]) => (
          <TextField key={k} size="small" label={label} type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} />
        ))}
      </Box>
      <Box>
        <Button variant="contained" onClick={() => save(() => api('/config/dispatch', { method: 'PUT', body: f }))}>
          Lưu tham số
        </Button>
      </Box>
    </Stack>
  );
}

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', entry: 'Nhập đơn', shipper: 'Ship' };

function Users({ users }: { users: UserView[] }) {
  const save = useSaver();
  const [rows, setRows] = useState<(Partial<UserView> & { pin?: string })[]>(users);
  useEffect(() => setRows(users), [users]);
  const set = (i: number, patch: Partial<UserView> & { pin?: string }) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Stack spacing={1.5}>
      {rows.map((u, i) => (
        <Stack key={u.id ?? `new${i}`} direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          <TextField size="small" label="Tên" value={u.name ?? ''} onChange={(e) => set(i, { name: e.target.value })} sx={{ width: 120 }} />
          <TextField size="small" label="SĐT" value={u.phone ?? ''} onChange={(e) => set(i, { phone: e.target.value.replace(/\D/g, '') })} sx={{ width: 130 }} />
          <TextField size="small" label={u.id ? 'PIN mới (để trống = giữ)' : 'PIN'} value={u.pin ?? ''} onChange={(e) => set(i, { pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} sx={{ width: 150 }} />
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
            <FormControlLabel
              key={r}
              control={
                <Checkbox
                  checked={!!u.roles?.includes(r)}
                  onChange={(e) => set(i, { roles: e.target.checked ? [...(u.roles ?? []), r] : (u.roles ?? []).filter((x) => x !== r) })}
                />
              }
              label={ROLE_LABEL[r]}
            />
          ))}
          <FormControlLabel control={<Checkbox checked={u.active ?? true} onChange={(e) => set(i, { active: e.target.checked })} />} label="Hoạt động" />
          <Button
            variant="contained"
            size="small"
            onClick={() =>
              save(() =>
                api('/config/users', { body: { id: u.id, name: u.name, phone: u.phone, roles: u.roles ?? [], active: u.active ?? true, ...(u.pin ? { pin: u.pin } : {}) } }),
              )
            }
          >
            Lưu
          </Button>
        </Stack>
      ))}
      <Box>
        <Button startIcon={<AddIcon />} onClick={() => setRows([...rows, { name: '', phone: '', roles: ['entry'], active: true }])}>
          Thêm người dùng
        </Button>
      </Box>
    </Stack>
  );
}

function ChangePin() {
  const save = useSaver();
  const [f, setF] = useState({ oldPin: '', newPin: '' });
  return (
    <Stack direction="row" spacing={1}>
      <TextField size="small" type="password" label="PIN cũ" value={f.oldPin} onChange={(e) => setF({ ...f, oldPin: e.target.value })} />
      <TextField size="small" type="password" label="PIN mới (4–6 số)" value={f.newPin} onChange={(e) => setF({ ...f, newPin: e.target.value })} />
      <Button variant="contained" onClick={async () => (await save(() => api('/auth/pin', { body: f }), 'Đã đổi PIN')) && setF({ oldPin: '', newPin: '' })}>
        Đổi PIN
      </Button>
    </Stack>
  );
}

export function SettingsPage() {
  const { data: config, error } = useConfig();
  const { data: users = [] } = useQuery({ queryKey: ['users'], queryFn: () => api<UserView[]>('/config/users') });
  if (error) return <Alert severity="error">{errMsg(error)}</Alert>;
  if (!config) return null;
  return (
    <Box>
      <Section title="Tòa / điểm giao" defaultExpanded>
        <Locations items={config.locations} />
      </Section>
      <Section title="Ca giao">
        <Slots items={config.slots} />
      </Section>
      <Section title="Người ship">
        <Shippers items={config.shippers} users={users} />
      </Section>
      <Section title="Bill giao hàng">
        <Shop />
      </Section>
      <Section title="Tài khoản nhận chuyển khoản">
        <Bank />
      </Section>
      <Section title="Tham số xếp ship">
        <DispatchParams value={config.dispatch} />
      </Section>
      <Section title="Người dùng & phân quyền">
        <Users users={users} />
      </Section>
      <Section title="Đổi PIN của tôi">
        <ChangePin />
      </Section>
    </Box>
  );
}
