import type { CustomerView, DispatchSettings, LocationView, ProductView, ShipperView, SlotView } from '@qlbh/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface ConfigView {
  locations: LocationView[];
  slots: SlotView[];
  shippers: ShipperView[];
  availability: { shipperId: number; date: string; off: boolean; acceptBefore: number | null; acceptFrom: number | null }[];
  dispatch: DispatchSettings;
}

export const useConfig = (date?: string) =>
  useQuery({ queryKey: ['config', date ?? ''], queryFn: () => api<ConfigView>(`/config${date ? `?date=${date}` : ''}`) });

export const useProducts = (date?: string, all = false) =>
  useQuery({
    queryKey: ['products', date ?? '', all],
    queryFn: () => api<ProductView[]>(`/products?${new URLSearchParams({ ...(date ? { date } : {}), ...(all ? { all: '1' } : {}) })}`),
  });

export const useCustomers = (enabled = true) =>
  useQuery({ queryKey: ['customers'], queryFn: () => api<CustomerView[]>('/customers'), enabled, staleTime: 60_000 });
