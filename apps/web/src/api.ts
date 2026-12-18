import type { MeView } from '@qlbh/shared';
import { addDays, todayVN } from '@qlbh/shared';
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { io } from 'socket.io-client';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Gọi API cùng origin (cookie phiên httpOnly). Lỗi mạng → ApiError(0). */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
      headers: opts.body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'Mất mạng — dữ liệu đang nhập vẫn giữ nguyên, thử lại khi có mạng');
  }
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    const msg = Array.isArray(j?.message) ? j.message.join('; ') : (j?.message ?? res.statusText);
    throw new ApiError(res.status, msg);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<MeView>('/auth/me').catch((e) => (e instanceof ApiError && e.status === 401 ? null : Promise.reject(e))),
    staleTime: Infinity,
  });
}

export const can = (me: MeView | null | undefined, ...roles: MeView['roles']) =>
  !!me && (me.roles.includes('admin') || roles.some((r) => me.roles.includes(r)));
export const isAdmin = (me: MeView | null | undefined) => !!me?.roles.includes('admin');

/** Ngày đang xem lưu trên URL (?d=). Mặc định hôm nay, sau 20h chuyển sang ngày mai. */
export function useDay(): [string, (d: string) => void] {
  const [params, setParams] = useSearchParams();
  const fallback = new Date().getHours() >= 20 ? addDays(todayVN(), 1) : todayVN();
  const day = params.get('d') ?? fallback;
  return [
    day,
    (d) =>
      setParams(
        (p) => {
          p.set('d', d);
          return p;
        },
        { replace: true },
      ),
  ];
}

const TOPIC_KEYS: Record<string, string[]> = {
  orders: ['orders', 'summary', 'prep', 'debts', 'reports', 'dispatch', 'mine', 'order', 'stock'],
  debts: ['debts', 'orders', 'summary', 'reports', 'mine'],
  dispatch: ['dispatch', 'mine', 'orders'],
  catalog: ['products', 'product', 'ingredients', 'ingredient', 'recipe', 'prep', 'stock'],
  inventory: ['stock', 'prep'],
  config: ['config', 'customers', 'dispatch', 'users'],
};

export function invalidateTopic(qc: QueryClient, topic: string) {
  for (const k of TOPIC_KEYS[topic] ?? []) qc.invalidateQueries({ queryKey: [k] });
}

/** Realtime: máy khác sửa → máy này tự làm mới trong vài giây. */
export function useRealtime(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const s = io({ path: '/socket.io', transports: ['websocket', 'polling'] });
    s.on('changed', (e: { topic: string }) => invalidateTopic(qc, e.topic));
    s.on('connect', () => qc.invalidateQueries());
    return () => {
      s.disconnect();
    };
  }, [enabled, qc]);
}
