import DownloadIcon from '@mui/icons-material/Download';
import { Box, Button, Chip, Paper, Stack, Tab, Tabs, Typography, useTheme } from '@mui/material';
import { DataGrid, GridColDef } from '@mui/x-data-grid';
import { DatePicker } from '@mui/x-date-pickers';
import { addDays, compareToPrev, formatDate, formatVnd, ReportRow, ReportView, todayVN } from '@qlbh/shared';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { api } from '../api';
import { Stat, StatRow } from '../components';

const money = (v: number | null | undefined) => (v == null ? '' : formatVnd(v));

/** Cột doanh thu + đường lãi theo ngày (SVG thuần). */
function DayChart({ rows }: { rows: ReportRow[] }) {
  const { palette } = useTheme();
  if (!rows.length) return null;
  const w = rows.length * 28;
  const h = 160;
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  const bw = 28;
  const y = (v: number) => h - 20 - (v / max) * (h - 30);
  const line = rows.map((r, i) => `${i * bw + bw / 2},${y(r.profit ?? 0)}`).join(' ');
  return (
    <Box sx={{ overflowX: 'auto', mb: 2 }}>
      <svg width={w} height={h} role="img" aria-label="Doanh thu và lãi theo ngày">
        {rows.map((r, i) => (
          <g key={r.key}>
            <rect x={i * bw + 3} y={y(r.revenue)} width={bw - 6} height={h - 20 - y(r.revenue)} fill={palette.secondary.main}>
              <title>{`${r.label}: ${formatVnd(r.revenue)}${r.profit != null ? ` · lãi ${formatVnd(r.profit)}` : ''}`}</title>
            </rect>
            <text x={i * bw + bw / 2} y={h - 5} fontSize="10" textAnchor="middle" fill="#666">
              {r.label.slice(0, 5)}
            </text>
          </g>
        ))}
        {rows.some((r) => r.profit != null) && <polyline points={line} fill="none" stroke={palette.primary.main} strokeWidth="2" />}
      </svg>
      <Typography variant="caption" color="text.secondary">
        Cột cam: doanh thu · Đường đỏ: lãi
      </Typography>
    </Box>
  );
}

const base = (first: string): GridColDef<ReportRow>[] => [
  { field: 'label', headerName: first, flex: 1.5, minWidth: 120 },
  { field: 'orders', headerName: 'Số đơn', width: 80, type: 'number' },
  { field: 'revenue', headerName: 'Doanh thu', width: 115, type: 'number', valueFormatter: money },
  { field: 'profit', headerName: 'Lãi', width: 105, type: 'number', valueFormatter: money },
  { field: 'profitPct', headerName: '% lãi', width: 70, type: 'number', valueFormatter: (v: number | null) => (v == null ? '' : `${v}%`) },
  { field: 'share', headerName: 'Tỉ trọng', width: 80, type: 'number', valueFormatter: (v: number) => `${v}%` },
];

const extra = (field: string, headerName: string, fmt?: (v: never) => string): GridColDef<ReportRow> => ({
  field,
  headerName,
  width: 120,
  valueGetter: (_v, row) => row.extra?.[field] ?? null,
  valueFormatter: fmt,
});

export function ReportsPage() {
  const today = todayVN();
  const [range, setRange] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const [tab, setTab] = useState(0);
  const { data: r, isLoading } = useQuery({
    queryKey: ['reports', range.from, range.to],
    queryFn: () => api<ReportView>(`/reports?from=${range.from}&to=${range.to}`),
  });
  const showProfit = r?.kpi.profit !== undefined;
  const hideProfit = { profit: showProfit, profitPct: showProfit };

  const presets = [
    { label: 'Tháng này', from: `${today.slice(0, 7)}-01`, to: today },
    { label: 'Tháng trước', from: dayjs(today).subtract(1, 'month').startOf('month').format('YYYY-MM-DD'), to: dayjs(today).subtract(1, 'month').endOf('month').format('YYYY-MM-DD') },
    { label: '7 ngày', from: addDays(today, -6), to: today },
    { label: 'Hôm nay', from: today, to: today },
  ];

  const tabs: { label: string; rows: ReportRow[]; cols: GridColDef<ReportRow>[] }[] = r
    ? [
        { label: 'Theo ngày', rows: r.byDay, cols: base('Ngày') },
        { label: 'Theo món', rows: r.byProduct, cols: [...base('Món'), { field: 'qty', headerName: 'SL', width: 70, type: 'number' }] },
        { label: 'Theo khách', rows: r.byCustomer, cols: [...base('Khách'), extra('lastOrder', 'Đặt gần nhất'), extra('owing', 'Nợ hiện tại', money as never)] },
        { label: 'Theo tòa', rows: r.byLocation, cols: base('Tòa') },
        { label: 'Theo ca', rows: r.bySlot, cols: base('Ca') },
        {
          label: 'Theo người ship',
          rows: r.byShipper,
          cols: [
            { field: 'label', headerName: 'Người ship', flex: 1, minWidth: 110 },
            extra('trips', 'Số lượt'),
            { field: 'orders', headerName: 'Số đơn', width: 80, type: 'number' },
            extra('minutes', 'Tổng phút'),
            extra('cash', 'Tiền mặt thu hộ', money as never),
          ],
        },
      ]
    : [];

  return (
    <Box>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }} alignItems="center">
        <DatePicker label="Từ" value={dayjs(range.from)} onChange={(v) => v && setRange({ ...range, from: v.format('YYYY-MM-DD') })} format="DD/MM/YYYY" slotProps={{ textField: { size: 'small', sx: { width: 165 } } }} />
        <DatePicker label="Đến" value={dayjs(range.to)} onChange={(v) => v && setRange({ ...range, to: v.format('YYYY-MM-DD') })} format="DD/MM/YYYY" slotProps={{ textField: { size: 'small', sx: { width: 165 } } }} />
        {presets.map((p) => (
          <Chip key={p.label} label={p.label} color={p.from === range.from && p.to === range.to ? 'primary' : 'default'} onClick={() => setRange({ from: p.from, to: p.to })} />
        ))}
        <Box sx={{ flex: 1 }} />
        <Button startIcon={<DownloadIcon />} href={`/api/reports/export/report.xlsx?from=${range.from}&to=${range.to}`}>
          Báo cáo Excel
        </Button>
        <Button startIcon={<DownloadIcon />} href={`/api/reports/export/orders.xlsx?from=${range.from}&to=${range.to}`}>
          Sổ đơn Excel
        </Button>
        <Button startIcon={<DownloadIcon />} href="/api/reports/export/data.xlsx">
          Danh mục Excel
        </Button>
      </Stack>

      {r && (
        <>
          <StatRow>
            <Stat label="Doanh thu" value={formatVnd(r.kpi.revenue)} hint={compareToPrev(r.kpi.revenue, r.prevKpi.revenue)} />
            {showProfit && <Stat label="Lãi" value={formatVnd(r.kpi.profit)} hint={compareToPrev(r.kpi.profit, r.prevKpi.profit)} />}
            {showProfit && <Stat label="% lãi" value={`${String(r.kpi.profitPct).replace('.', ',')}%`} hint={compareToPrev(r.kpi.profitPct, r.prevKpi.profitPct, 'points')} />}
            <Stat label="Số đơn" value={r.kpi.orders} hint={compareToPrev(r.kpi.orders, r.prevKpi.orders)} />
            <Stat label="Giá trị đơn TB" value={formatVnd(r.kpi.avgOrder)} hint={compareToPrev(r.kpi.avgOrder, r.prevKpi.avgOrder)} />
            <Stat label="Số ngày bán" value={r.kpi.days} hint={compareToPrev(r.kpi.days, r.prevKpi.days)} />
            <Stat label="Chưa thu (trong kỳ)" value={formatVnd(r.kpi.unpaid)} hint={compareToPrev(r.kpi.unpaid, r.prevKpi.unpaid)} />
            <Stat label="Đã thu" value={formatVnd(r.paidByMethod.cash + r.paidByMethod.transfer + r.paidByMethod.unknown)} hint={`TM ${formatVnd(r.paidByMethod.cash)} · CK ${formatVnd(r.paidByMethod.transfer)}`} />
          </StatRow>
          <DayChart rows={r.byDay} />
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 1 }}>
            {tabs.map((t) => (
              <Tab key={t.label} label={t.label} />
            ))}
            <Tab label="Công nợ theo khách" />
          </Tabs>
          {tab < tabs.length ? (
            <Box sx={{ height: 480 }}>
              <DataGrid
                rows={tabs[tab].rows}
                getRowId={(x) => x.key}
                columns={tabs[tab].cols}
                columnVisibilityModel={hideProfit}
                density="compact"
                loading={isLoading}
              />
            </Box>
          ) : (
            <Stack spacing={1}>
              {r.debtsByCustomer.map((d) => (
                <Paper key={d.customerId} variant="outlined" sx={{ p: 1.25 }}>
                  <Stack direction="row" justifyContent="space-between" sx={{ flexWrap: 'wrap' }}>
                    <Typography fontWeight={600}>
                      {d.name} · {d.orders} đơn · nợ từ {formatDate(d.since)} · {d.maxReminders ? `Đã nhắc ${d.maxReminders} lần` : 'Chưa nhắc'}
                    </Typography>
                    <Typography fontWeight={700}>{formatVnd(d.owing)}</Typography>
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    0–3 ngày {formatVnd(d.age['0-3'])} · 4–7 ngày {formatVnd(d.age['4-7'])} · &gt; 7 ngày {formatVnd(d.age['>7'])}
                  </Typography>
                </Paper>
              ))}
              <Typography fontWeight={700} textAlign="right">
                Tổng chưa thu {formatVnd(r.debtsByCustomer.reduce((s, d) => s + d.owing, 0))} · đã nhắc{' '}
                {formatVnd(r.debtsByCustomer.filter((d) => d.maxReminders > 0).reduce((s, d) => s + d.owing, 0))}
              </Typography>
            </Stack>
          )}
        </>
      )}
    </Box>
  );
}
