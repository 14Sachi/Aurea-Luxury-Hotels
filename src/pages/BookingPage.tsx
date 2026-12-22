import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { SafeImage } from '../components/SafeImage.tsx';
import { ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { PriceBreakdown } from '../features/booking/PriceBreakdown.tsx';
import { useHotelDetailQuery } from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { apiFetch, ApiClientError } from '../lib/api/client.ts';
import type { BookingDetail, PriceQuote, Room } from '../lib/api/types.ts';
import { addDaysIso } from '../lib/format.ts';

interface AvailabilityResponse {
  available: boolean;
  reason: string | null;
  room: Room;
  quote: PriceQuote | null;
  promoError: string | null;
}

export default function BookingPage() {
  usePageMeta('Reserve Suite — AUREA', 'Verify live availability and review your server-calculated stay total.');
  const { hotelId = '', roomId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || addDaysIso(14));
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || addDaysIso(17));
  const [guests, setGuests] = useState(Number(searchParams.get('guests') || '2') || 2);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const hotelQuery = useHotelDetailQuery(hotelId);

  const availabilityQuery = useQuery({
    queryKey: ['availability', hotelId, roomId, checkIn, checkOut, guests, appliedPromo],
    enabled: Boolean(hotelId && roomId && checkIn && checkOut),
    queryFn: () => {
      const qs = new URLSearchParams({
        checkIn,
        checkOut,
        guests: String(guests),
        ...(appliedPromo ? { promoCode: appliedPromo } : {}),
      });
      return apiFetch<AvailabilityResponse>(
        `/api/hotels/${encodeURIComponent(hotelId)}/rooms/${encodeURIComponent(roomId)}/availability?${qs.toString()}`,
        { skipAuth: true },
      );
    },
  });

  const createBooking = useMutation({
    mutationFn: () =>
      apiFetch<{ booking: BookingDetail }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          hotelId: Number(hotelId),
          roomId: Number(roomId),
          checkIn,
          checkOut,
          guests,
          ...(appliedPromo ? { promoCode: appliedPromo } : {}),
          ...(specialRequests.trim() ? { specialRequests: specialRequests.trim() } : {}),
        }),
      }),
    onSuccess: (data) => {
      navigate(`/checkout/${data.booking.id}`);
    },
    onError: (err) => {
      setSubmitError(err instanceof ApiClientError ? err.message : 'Unable to hold this reservation.');
    },
  });

  if (hotelQuery.isLoading) return <PageLoader label="Preparing your reservation..." />;
  if (hotelQuery.isError || !hotelQuery.data) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16">
        <ErrorBanner message="Could not load property details for this booking." />
      </div>
    );
  }

  const hotel = hotelQuery.data.hotel;
  const room = hotelQuery.data.rooms.find((r) => String(r.id) === roomId);
  const avail = availabilityQuery.data;

  if (!room) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16">
        <ErrorBanner message="The requested suite could not be found." />
      </div>
    );
  }

  const handleReserve = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!user) {
      navigate('/login', {
        state: {
          from: `/book/${hotelId}/${roomId}?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}`,
        },
      });
      return;
    }
    createBooking.mutate();
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-12">
      <Link
        to={`/hotels/${hotel.slug}`}
        className="mb-8 inline-flex items-center gap-2 text-xs font-medium text-[#5C564D] hover:text-[#1A1815]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {hotel.name}
      </Link>

      <h1 className="font-serif text-4xl text-[#1A1815]">Reserve your stay</h1>
      <p className="mt-2 text-sm text-[#5C564D]">
        Suites are held for 15 minutes upon reservation while you complete secure payment.
      </p>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1.2fr_0.8fr]">
        <form onSubmit={handleReserve} className="space-y-8">
          {/* Dates & Guests */}
          <fieldset className="space-y-5 border-b border-[#1A1815]/10 pb-8">
            <legend className="font-serif text-2xl text-[#1A1815]">Stay dates & guests</legend>
            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <label htmlFor="book-checkin" className="block text-xs font-medium text-[#5C564D]">
                  Check-in
                </label>
                <input
                  id="book-checkin"
                  type="date"
                  required
                  value={checkIn}
                  min={addDaysIso(0)}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3 py-2.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="book-checkout" className="block text-xs font-medium text-[#5C564D]">
                  Check-out
                </label>
                <input
                  id="book-checkout"
                  type="date"
                  required
                  value={checkOut}
                  min={checkIn || addDaysIso(1)}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3 py-2.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="book-guests" className="block text-xs font-medium text-[#5C564D]">
                  Guests (max {room.maxGuests})
                </label>
                <select
                  id="book-guests"
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value))}
                  className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3 py-2.5 text-sm tabular-nums"
                >
                  {Array.from({ length: room.maxGuests }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'guest' : 'guests'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {availabilityQuery.isFetching && (
              <p className="text-xs text-[#5C564D]">Checking live availability...</p>
            )}
            {availabilityQuery.isError && (
              <ErrorBanner
                message={
                  availabilityQuery.error instanceof ApiClientError
                    ? availabilityQuery.error.message
                    : 'Please select valid check-in and check-out dates.'
                }
              />
            )}
            {avail && avail.available && (
              <p className="flex items-center gap-2 text-sm text-[#1A1815]">
                <CheckCircle2 className="h-4 w-4 text-[#8C6D14]" aria-hidden="true" />
                Available for your selected dates.
              </p>
            )}
            {avail && !avail.available && (
              <p role="alert" className="flex items-center gap-2 text-sm text-[#9A3412]">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                {avail.reason ?? 'Unavailable for these dates.'}
              </p>
            )}
          </fieldset>

          {/* Promo Code */}
          <fieldset className="space-y-3 border-b border-[#1A1815]/10 pb-8">
            <legend className="font-serif text-2xl text-[#1A1815]">Promo code</legend>
            <div className="flex gap-3">
              <label htmlFor="promo-code" className="sr-only">Promo code</label>
              <input
                id="promo-code"
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                placeholder="Enter code (e.g. AUREA10)"
                className="flex-1 border border-[#1A1815]/20 bg-white/70 px-3.5 py-2.5 text-sm uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal"
              />
              <button
                type="button"
                onClick={() => setAppliedPromo(promoInput.trim().toUpperCase())}
                className="border border-[#1A1815] px-5 py-2.5 text-xs font-medium text-[#1A1815] transition-colors hover:bg-[#1A1815] hover:text-[#F8F6F2]"
              >
                Apply
              </button>
            </div>
            {avail?.promoError && (
              <p className="text-xs text-[#9A3412]">{avail.promoError}</p>
            )}
          </fieldset>

          {/* Special Requests */}
          <div>
            <label htmlFor="special-requests" className="block font-serif text-2xl text-[#1A1815]">
              Concierge requests
            </label>
            <textarea
              id="special-requests"
              rows={3}
              maxLength={500}
              value={specialRequests}
              onChange={(e) => setSpecialRequests(e.target.value)}
              placeholder="Arrival time, dietary notes, private transfers..."
              className="mt-3 w-full border border-[#1A1815]/20 bg-white/70 p-3.5 text-sm text-[#1A1815]"
            />
          </div>

          {submitError && <ErrorBanner message={submitError} />}

          <button
            type="submit"
            disabled={!avail?.available || !avail?.quote || createBooking.isPending}
            className="w-full bg-[#1A1815] px-6 py-3.5 text-sm font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14] disabled:opacity-45"
          >
            {createBooking.isPending
              ? 'Holding suite...'
              : user
                ? 'Hold suite & continue to payment'
                : 'Sign in to reserve'}
          </button>
        </form>

        {/* Server-calculated Summary */}
        <aside className="h-fit border border-[#1A1815]/10 bg-[#EFECE6]/55 p-6">
          <div className="aspect-[4/3] overflow-hidden bg-[#EFECE6]">
            <SafeImage
              src={room.imageUrl}
              alt={`${room.name} at ${hotel.name}`}
              width={480}
              height={360}
              className="h-full w-full object-cover"
            />
          </div>
          <p className="mt-4 text-xs text-[#8C6D14]">{hotel.name}</p>
          <h2 className="mt-1 font-serif text-2xl text-[#1A1815]">{room.name}</h2>
          <p className="mt-1 text-xs text-[#5C564D]">
            {hotel.destination}, {hotel.country}
          </p>

          <div className="mt-6 border-t border-[#1A1815]/10 pt-5">
            {avail?.quote ? (
              <PriceBreakdown quote={avail.quote} />
            ) : (
              <p className="text-sm text-[#5C564D]">
                Select available dates to view the server-calculated price breakdown.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
