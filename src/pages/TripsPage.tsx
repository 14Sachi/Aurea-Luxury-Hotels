import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeImage } from '../components/SafeImage.tsx';
import { EmptyState, ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { ReviewForm } from '../features/trips/ReviewForm.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { apiFetch, ApiClientError } from '../lib/api/client.ts';
import type { BookingSummary } from '../lib/api/types.ts';
import { formatShortDate, formatUsd, statusLabel } from '../lib/format.ts';

export default function TripsPage() {
  usePageMeta('My Trips — AUREA', 'View upcoming reservations, complete pending payments, or review completed stays.');
  const qc = useQueryClient();
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['my-bookings'],
    queryFn: () => apiFetch<{ data: BookingSummary[] }>('/api/bookings'),
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      setActionError(null);
      void qc.invalidateQueries({ queryKey: ['my-bookings'] });
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to cancel reservation.');
    },
  });

  if (query.isLoading) return <PageLoader label="Loading your itineraries..." />;

  const bookings = query.data?.data ?? [];

  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <header className="mb-10">
        <p className="text-xs font-medium text-[#8C6D14]">Itineraries</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">My Trips</h1>
      </header>

      {query.isError && <ErrorBanner message="Unable to load your trips." onRetry={() => void query.refetch()} />}
      {actionError && <div className="mb-6"><ErrorBanner message={actionError} /></div>}

      {!query.isError && bookings.length === 0 && (
        <EmptyState
          title="No reservations yet"
          description="When you hold or confirm a sanctuary, your full itinerary and reference will appear here."
          action={
            <Link to="/hotels" className="bg-[#1A1815] px-6 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]">
              Explore the collection
            </Link>
          }
        />
      )}

      <div className="divide-y divide-[#1A1815]/10 border-y border-[#1A1815]/10">
        {bookings.map((b) => (
          <article key={b.id} className="py-8">
            <div className="grid gap-6 md:grid-cols-[220px_1fr_auto] md:items-center">
              <div className="aspect-[4/3] overflow-hidden bg-[#EFECE6]">
                <SafeImage
                  src={b.hotelImage}
                  alt={`${b.hotelName} in ${b.hotelDestination}`}
                  width={320}
                  height={240}
                  className="h-full w-full object-cover"
                />
              </div>

              <div>
                <p className="text-xs text-[#5C564D]">
                  <span className="font-mono text-[#1A1815]">{b.reference}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className={b.status === 'confirmed' || b.status === 'completed' ? 'font-medium text-[#8C6D14]' : ''}>
                    {statusLabel(b.status)}
                  </span>
                </p>
                <h2 className="mt-1 font-serif text-2xl text-[#1A1815]">{b.hotelName}</h2>
                <p className="text-sm text-[#5C564D]">
                  {b.roomName} · {b.hotelDestination}
                </p>
                <p className="mt-2 text-xs tabular-nums text-[#5C564D]">
                  {formatShortDate(b.checkIn)} – {formatShortDate(b.checkOut)} · {b.guests} guests
                </p>
              </div>

              <div className="flex flex-col items-start gap-3 md:items-end">
                <p className="font-serif text-2xl tabular-nums text-[#1A1815]">
                  {formatUsd(b.totalCents, true)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {b.status === 'pending' && (
                    <Link
                      to={`/checkout/${b.id}`}
                      className="whitespace-nowrap bg-[#1A1815] px-4 py-2 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
                    >
                      Complete payment
                    </Link>
                  )}
                  {(b.status === 'pending' || b.status === 'confirmed') && (
                    <button
                      type="button"
                      disabled={cancelMutation.isPending}
                      onClick={() => cancelMutation.mutate(b.id)}
                      className="whitespace-nowrap border border-[#1A1815]/25 px-4 py-2 text-xs font-medium text-[#1A1815] hover:border-[#1A1815]"
                    >
                      Cancel
                    </button>
                  )}
                  {b.canReview && (
                    <button
                      type="button"
                      onClick={() => setReviewingId(b.id)}
                      className="whitespace-nowrap border border-[#8C6D14] px-4 py-2 text-xs font-medium text-[#8C6D14] hover:bg-[#8C6D14] hover:text-[#F8F6F2]"
                    >
                      Write review
                    </button>
                  )}
                </div>
              </div>
            </div>

            {reviewingId === b.id && (
              <ReviewForm
                bookingId={b.id}
                hotelName={b.hotelName}
                onDone={() => setReviewingId(null)}
              />
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
