import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api/client.ts';
import type { HotelDetail, HotelSummary, Pagination, ReviewItem, Room, WishlistItem } from '../../lib/api/types.ts';
import { useAuth } from '../auth/AuthContext.tsx';

export interface HotelListParams {
  destination?: string;
  region?: string;
  country?: string;
  amenity?: string;
  category?: string;
  minRating?: string;
  maxPrice?: string;
  guests?: string;
  checkIn?: string;
  checkOut?: string;
  sort?: string;
  featured?: string;
  page?: number;
  limit?: number;
}

export function useHotelsQuery(params: HotelListParams) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') qs.set(key, String(value));
  });
  const queryString = qs.toString();

  return useQuery({
    queryKey: ['hotels', queryString],
    queryFn: () =>
      apiFetch<{ data: HotelSummary[]; pagination: Pagination }>(
        `/api/hotels${queryString ? `?${queryString}` : ''}`,
        { skipAuth: true },
      ),
  });
}

export function useHotelDetailQuery(idOrSlug: string) {
  return useQuery({
    queryKey: ['hotel', idOrSlug],
    enabled: Boolean(idOrSlug),
    queryFn: () =>
      apiFetch<{ hotel: HotelDetail; rooms: Room[]; reviews: ReviewItem[] }>(
        `/api/hotels/${encodeURIComponent(idOrSlug)}`,
        { skipAuth: true },
      ),
  });
}

export function useWishlistQuery() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['wishlist', user?.id],
    enabled: Boolean(user),
    queryFn: () => apiFetch<{ data: WishlistItem[] }>('/api/wishlist'),
  });
}

export function useToggleWishlistMutation() {
  const qc = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ hotelId, nextSaved }: { hotelId: number; nextSaved: boolean }) => {
      if (nextSaved) {
        return apiFetch('/api/wishlist', {
          method: 'POST',
          body: JSON.stringify({ hotelId }),
        });
      }
      return apiFetch(`/api/wishlist/${hotelId}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['wishlist', user?.id] });
    },
  });
}
