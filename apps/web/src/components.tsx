import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import { Box, Chip, IconButton, Paper, Stack, Typography } from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers';
import { addDays, DebtColor, todayVN } from '@qlbh/shared';
import dayjs from 'dayjs';
import { ReactNode } from 'react';

/** Thanh chọn ngày: ‹ ngày › + Hôm nay / Ngày mai. */
export function DateBar({ day, onChange, right }: { day: string; onChange: (d: string) => void; right?: ReactNode }) {
  const today = todayVN();
  return (
    <Stack direction="row" alignItems="center" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 1, mb: 1.5 }}>
      <IconButton onClick={() => onChange(addDays(day, -1))} aria-label="Ngày trước">
        <ChevronLeft />
      </IconButton>
      <DatePicker
        value={dayjs(day)}
        onChange={(v) => v?.isValid() && onChange(v.format('YYYY-MM-DD'))}
        format="dd DD/MM/YY"
        slotProps={{ textField: { size: 'small', sx: { width: 165 } } }}
      />
      <IconButton onClick={() => onChange(addDays(day, 1))} aria-label="Ngày sau">
        <ChevronRight />
      </IconButton>
      <Chip label="Hôm nay" color={day === today ? 'primary' : 'default'} onClick={() => onChange(today)} />
      <Chip label="Ngày mai" color={day === addDays(today, 1) ? 'primary' : 'default'} onClick={() => onChange(addDays(today, 1))} />
      <Box sx={{ flex: 1 }} />
      {right}
    </Stack>
  );
}

/** Màu quy ước của sheet: xanh đã thu, hồng nhắc 1–2, đỏ đậm nhắc ≥ 3, xám chưa giao. */
export const DEBT_BG: Record<DebtColor, string | undefined> = {
  green: '#e8f5e9',
  pink: '#fce4ec',
  red: '#ef9a9a',
  none: undefined,
  grey: undefined,
};

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5, minWidth: 130, flex: '1 1 130px' }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="h6" sx={{ lineHeight: 1.3 }}>
        {value}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      )}
    </Paper>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return (
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
      {children}
    </Stack>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
      {children}
    </Typography>
  );
}
