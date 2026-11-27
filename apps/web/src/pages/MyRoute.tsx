import ChatIcon from '@mui/icons-material/Chat';
import PhoneIcon from '@mui/icons-material/Phone';
import { Alert, Box, IconButton, Stack, Typography } from '@mui/material';
import { DispatchStopView, DispatchTrip, formatVnd, OrderView, slotLabel } from '@qlbh/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, useDay, useMe } from '../api';
import { DateBar, Empty, Stat, StatRow } from '../components';
import { OrderCard, PayMenu } from './Orders';

interface Mine {
  status: 'draft' | 'final' | null;
  trips?: DispatchTrip[];
  stops: (DispatchStopView & { order: OrderView })[];
}

/** Người ship: tuyến của tôi theo lượt, gọi/nhắn khách, đánh dấu Đã giao / Đã thu. */
export function MyRoutePage() {
  const [day, setDay] = useDay();
  const { data: me } = useMe();
  const [pay, setPay] = useState<{ el: HTMLElement; o: OrderView } | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['mine', day],
    queryFn: () => api<Mine>(`/dispatch/${day}/mine`),
    enabled: me?.shipperId != null,
  });

  if (me?.shipperId == null) return <Alert severity="info">Tài khoản chưa gắn với người ship. Nhờ admin gắn trong Cấu hình → Người ship.</Alert>;

  const stops = data?.stops ?? [];
  const trips = [...new Set(stops.map((s) => s.trip))];
  const left = stops.filter((s) => s.order.deliveryStatus === 'pending');
  const cash = stops.filter((s) => !s.order.paid && s.order.deliveryStatus !== 'cancelled').reduce((sum, s) => sum + s.order.total, 0);

  return (
    <Box>
      <DateBar day={day} onChange={setDay} />
      {error && <Alert severity="error">{String(error)}</Alert>}
      {data?.status === 'draft' && <Alert severity="info" sx={{ mb: 1 }}>Tuyến đang là nháp (chỉ admin thấy) — chưa chốt & gửi.</Alert>}
      {!isLoading && !stops.length && <Empty>Chưa có tuyến được gửi cho bạn ngày này.</Empty>}
      {stops.length > 0 && (
        <StatRow>
          <Stat label="Còn phải giao" value={`${left.length}/${stops.length}`} />
          <Stat label="Tiền cần thu" value={formatVnd(cash)} />
        </StatRow>
      )}
      {trips.map((t) => {
        const list = stops.filter((s) => s.trip === t).sort((a, b) => a.seq - b.seq);
        const trip = data?.trips?.find((x) => x.index === t);
        return (
          <Box key={t} sx={{ mb: 2 }}>
            <Typography variant="subtitle1" fontWeight={600}>
              Lượt {list[0].shipperTrip} · {trip?.slots.map((s) => slotLabel(s)).join(', ')} · {list.at(-1)?.cumulative}′
            </Typography>
            <Stack spacing={1}>
              {list.map((s) => (
                <Box key={s.orderId}>
                  <Stack direction="row" alignItems="center" spacing={0.5}>
                    <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                      {s.label} · {slotLabel(s.order.slotMinutes)}
                      {s.eta != null ? ` · dự kiến ~${slotLabel(s.eta)}` : ''}
                    </Typography>
                    {s.order.customerPhone && (
                      <>
                        <IconButton size="small" href={`tel:${s.order.customerPhone}`} aria-label="Gọi">
                          <PhoneIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" href={`sms:${s.order.customerPhone}`} aria-label="Nhắn tin">
                          <ChatIcon fontSize="small" />
                        </IconButton>
                      </>
                    )}
                  </Stack>
                  <OrderCard o={s.order} onPay={(el) => setPay({ el, o: s.order })} />
                </Box>
              ))}
            </Stack>
          </Box>
        );
      })}
      <PayMenu anchor={pay?.el ?? null} order={pay?.o ?? null} onClose={() => setPay(null)} />
    </Box>
  );
}
