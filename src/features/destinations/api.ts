import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api/client.ts';
import type {
  DestinationSummary,
  DestinationsResponse,
  HotelSummary,
} from '../../lib/api/types.ts';

export interface DestinationListParams {
  region?: string;
  country?: string;
  search?: string;
}

export function useDestinationsQuery(params: DestinationListParams = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') qs.set(key, String(value));
  });
  const queryString = qs.toString();

  return useQuery({
    queryKey: ['destinations', queryString],
    queryFn: () =>
      apiFetch<DestinationsResponse>(
        `/api/destinations${queryString ? `?${queryString}` : ''}`,
        { skipAuth: true },
      ),
  });
}

export function useDestinationDetailQuery(slug: string) {
  return useQuery({
    queryKey: ['destination', slug],
    enabled: Boolean(slug),
    queryFn: () =>
      apiFetch<{ destination: DestinationSummary; hotels: HotelSummary[] }>(
        `/api/destinations/${encodeURIComponent(slug)}`,
        { skipAuth: true },
      ),
  });
}
