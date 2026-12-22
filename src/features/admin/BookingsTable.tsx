import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorBanner } from '../../components/StateBlocks.tsx';
import { apiFetch, ApiClientError } from '../../lib/api/client.ts';
import type { AdminBookingRow, Pagination } from '../../lib/api/types.ts';
import { formatShortDate, formatUsd, statusLabel } from '../../lib/format.ts';

export function BookingsTable() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-bookings', status, search, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '10' });
      if (status) qs.set('status', status);
      if (search.trim()) qs.set('search', search.trim());
      return apiFetch<{ data: AdminBookingRow[]; pagination: Pagination }>(
        `/api/admin/bookings?${qs.toString()}`,
      );
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/admin/bookings/${encodeURIComponent(id)}/complete`, { method: 'POST' }),
    onSuccess: () => {
      setActionErr(null);
      void qc.invalidateQueries({ queryKey: ['admin-bookings'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err) => {
      setActionErr(err instanceof ApiClientError ? err.message : 'Unable to mark stay completed.');
    },
  });

  const rows = query.data?.data ?? [];
  const pagination = query.data?.pagination;

  return (
    <section className="border border-[#1A1815]/10 bg-white/70 p-6" aria-labelledby="admin-bookings-heading">
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <h2 id="admin-bookings-heading" className="font-serif text-2xl text-[#1A1815]">
          Reservations
        </h2>
        <div className="flex flex-wrap gap-3">
          <label htmlFor="admin-search" className="sr-only">Search reservations</label>
          <input
            id="admin-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ref, guest, or hotel..."
            className="border border-[#1A1815]/20 bg-white px-3 py-1.5 text-xs"
          />
          <label htmlFor="admin-status" className="sr-only">Filter by status</label>
          <select
            id="admin-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="border border-[#1A1815]/20 bg-white px-3 py-1.5 text-xs"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending payment</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="expired">Hold expired</option>
          </select>
        </div>
      </div>

      {actionErr && <div className="mb-4"><ErrorBanner message={actionErr} /></div>}
      {query.isError && <ErrorBanner message="Failed to load reservations." onRetry={() => void query.refetch()} />}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#1A1815]/15 text-[#5C564D]">
              <th className="py-2.5 pr-4 font-medium">Reference</th>
              <th className="py-2.5 pr-4 font-medium">Guest</th>
              <th className="py-2.5 pr-4 font-medium">Sanctuary</th>
              <th className="py-2.5 pr-4 font-medium">Dates</th>
              <th className="py-2.5 pr-4 font-medium">Status</th>
              <th className="py-2.5 pr-4 text-right font-medium">Total</th>
              <th className="py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A1815]/10">
            {query.isLoading && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#5C564D]">Loading bookings...</td>
              </tr>
            )}
            {!query.isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#5C564D]">No reservations match your filter.</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[#EFECE6]/50">
                <td className="py-3 pr-4 font-mono tabular-nums text-[#1A1815]">{r.reference}</td>
                <td className="py-3 pr-4">
                  <div className="font-medium text-[#1A1815]">{r.guestName}</div>
                  <div className="text-[#5C564D]">{r.guestEmail}</div>
                </td>
                <td className="py-3 pr-4">
                  <div className="text-[#1A1815]">{r.hotelName}</div>
                  <div className="text-[#5C564D]">{r.roomName}</div>
                </td>
                <td className="py-3 pr-4 tabular-nums text-[#5C564D]">
                  {formatShortDate(r.checkIn)} – {formatShortDate(r.checkOut)}
                </td>
                <td className="py-3 pr-4 text-[#1A1815]">{statusLabel(r.status)}</td>
                <td className="py-3 pr-4 text-right font-medium tabular-nums text-[#1A1815]">
                  {formatUsd(r.totalCents, true)}
                </td>
                <td className="py-3 text-right">
                  {r.status === 'confirmed' && (
                    <button
                      type="button"
                      disabled={completeMutation.isPending}
                      onClick={() => completeMutation.mutate(r.id)}
                      className="whitespace-nowrap border border-[#8C6D14] px-2.5 py-1 text-[11px] font-medium text-[#8C6D14] hover:bg-[#8C6D14] hover:text-[#F8F6F2]"
                    >
                      Mark completed
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-5 flex items-center justify-end gap-3 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="border border-[#1A1815]/25 px-3 py-1.5 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="tabular-nums text-[#5C564D]">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="border border-[#1A1815]/25 px-3 py-1.5 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
