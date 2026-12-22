import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { BookingsTable } from '../features/admin/BookingsTable.tsx';
import { HotelForm } from '../features/admin/HotelForm.tsx';
import { RevenueChart } from '../features/admin/RevenueChart.tsx';
import { useHotelsQuery } from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { apiFetch } from '../lib/api/client.ts';
import type { AdminStatsResponse, HotelSummary } from '../lib/api/types.ts';
import { categoryLabel, formatUsd } from '../lib/format.ts';

export default function AdminPage() {
  usePageMeta('Admin Console — AUREA', 'Portfolio KPIs, reservations management, and sanctuary administration.');
  const qc = useQueryClient();
  const [showHotelForm, setShowHotelForm] = useState(false);
  const [editingHotel, setEditingHotel] = useState<HotelSummary | null>(null);
  const [jobSummary, setJobSummary] = useState<string | null>(null);

  const statsQuery = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => apiFetch<AdminStatsResponse>('/api/admin/stats'),
  });

  const hotelsQuery = useHotelsQuery({ limit: 50, sort: 'name' });

  const deleteHotel = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/admin/hotels/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hotels'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
  });

  const runJobs = useMutation({
    mutationFn: () =>
      apiFetch<{ expiredBookings: number; completedBookings: number; pointsAwarded: number }>(
        '/api/admin/jobs/run',
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      setJobSummary(
        `Expired ${res.expiredBookings} stale holds, completed ${res.completedBookings} stays, awarded ${res.pointsAwarded} loyalty points.`,
      );
      void qc.invalidateQueries({ queryKey: ['admin-bookings'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
  });

  if (statsQuery.isLoading) return <PageLoader label="Loading estate analytics..." />;
  const kpis = statsQuery.data?.kpis;

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-6 py-12">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#8C6D14]">Administration</p>
          <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">Estate Console</h1>
        </div>
        <button
          type="button"
          disabled={runJobs.isPending}
          onClick={() => runJobs.mutate()}
          className="border border-[#1A1815]/30 px-4 py-2 text-xs font-medium text-[#1A1815] hover:border-[#1A1815] disabled:opacity-50"
        >
          {runJobs.isPending ? 'Running jobs...' : 'Run expiry & completion jobs'}
        </button>
      </header>

      {jobSummary && (
        <p role="status" className="border border-[#8C6D14]/35 bg-[#EFECE6] px-4 py-3 text-xs text-[#1A1815]">
          {jobSummary}
        </p>
      )}

      {statsQuery.isError && (
        <ErrorBanner message="Unable to load KPI metrics." onRetry={() => void statsQuery.refetch()} />
      )}

      {/* KPI Strip */}
      {kpis && (
        <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Confirmed revenue', value: formatUsd(kpis.confirmedRevenueCents) },
            { label: 'Total bookings', value: String(kpis.totalBookings) },
            { label: 'Active stays', value: String(kpis.activeStays) },
            { label: 'Portfolio rating', value: kpis.avgRating.toFixed(2) },
          ].map((stat) => (
            <div key={stat.label} className="border border-[#1A1815]/10 bg-white/70 p-6">
              <p className="text-xs text-[#5C564D]">{stat.label}</p>
              <p className="mt-2 font-serif text-3xl tabular-nums text-[#1A1815]">{stat.value}</p>
            </div>
          ))}
        </section>
      )}

      {statsQuery.data && <RevenueChart data={statsQuery.data.revenueByHotel} />}

      <BookingsTable />

      {/* Hotel Portfolio Management */}
      <section className="border border-[#1A1815]/10 bg-white/70 p-6" aria-labelledby="admin-hotels-heading">
        <div className="flex items-center justify-between gap-4">
          <h2 id="admin-hotels-heading" className="font-serif text-2xl text-[#1A1815]">
            Sanctuaries
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditingHotel(null);
              setShowHotelForm(true);
            }}
            className="bg-[#1A1815] px-4 py-2 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
          >
            Add sanctuary
          </button>
        </div>

        {showHotelForm && (
          <HotelForm
            editing={editingHotel}
            onClose={() => {
              setShowHotelForm(false);
              setEditingHotel(null);
            }}
          />
        )}

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1A1815]/15 text-[#5C564D]">
                <th className="py-2.5 pr-4 font-medium">Name</th>
                <th className="py-2.5 pr-4 font-medium">Destination</th>
                <th className="py-2.5 pr-4 font-medium">Category</th>
                <th className="py-2.5 pr-4 text-right font-medium">From / night</th>
                <th className="py-2.5 pr-4 text-right font-medium">Rating</th>
                <th className="py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1815]/10">
              {(hotelsQuery.data?.data ?? []).map((h) => (
                <tr key={h.id} className="hover:bg-[#EFECE6]/50">
                  <td className="py-3 pr-4 font-medium text-[#1A1815]">{h.name}</td>
                  <td className="py-3 pr-4 text-[#5C564D]">{h.destination}, {h.country}</td>
                  <td className="py-3 pr-4 text-[#5C564D]">{categoryLabel(h.category)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums text-[#1A1815]">{formatUsd(h.minPriceCents)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums text-[#1A1815]">{h.rating.toFixed(2)}</td>
                  <td className="py-3 text-right">
                    <div className="inline-flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingHotel(h);
                          setShowHotelForm(true);
                        }}
                        className="font-medium text-[#8C6D14] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHotel.mutate(h.id)}
                        className="text-[#9A3412] hover:underline"
                      >
                        Archive
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
