import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { CheckCircle2, Clock } from 'lucide-react';
import { SafeImage } from '../components/SafeImage.tsx';
import { ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { apiFetch, ApiClientError } from '../lib/api/client.ts';
import type { BookingDetail } from '../lib/api/types.ts';
import { formatShortDate, formatUsd, statusLabel } from '../lib/format.ts';

function StripePaymentForm({ bookingId, totalCents, onPaid }: { bookingId: string; totalCents: number; onPaid: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    setErrorMsg(null);

    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/checkout/${bookingId}`,
      },
      redirect: 'if_required',
    });

    if (error) {
      setErrorMsg(error.message ?? 'Payment could not be processed.');
      setSubmitting(false);
    } else {
      onPaid();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <PaymentElement />
      {errorMsg && <ErrorBanner message={errorMsg} />}
      <button
        type="submit"
        disabled={!stripe || submitting}
        className="w-full bg-[#1A1815] px-6 py-3.5 text-sm font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14] disabled:opacity-50"
      >
        {submitting ? 'Confirming payment...' : `Pay ${formatUsd(totalCents, true)}`}
      </button>
    </form>
  );
}

export default function CheckoutPage() {
  usePageMeta('Checkout — AUREA', 'Complete secure payment to confirm your reservation.');
  const { bookingId = '' } = useParams();
  const qc = useQueryClient();
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [awaitingWebhook, setAwaitingWebhook] = useState(false);

  const bookingQuery = useQuery({
    queryKey: ['booking', bookingId],
    enabled: Boolean(bookingId),
    refetchInterval: awaitingWebhook ? 2500 : false,
    queryFn: () => apiFetch<{ booking: BookingDetail }>(`/api/bookings/${encodeURIComponent(bookingId)}`),
  });

  const booking = bookingQuery.data?.booking;

  const intentQuery = useQuery({
    queryKey: ['payment-intent', bookingId],
    enabled: Boolean(booking && booking.status === 'pending'),
    retry: false,
    queryFn: () =>
      apiFetch<{ clientSecret: string; publishableKey: string | null; amountCents: number }>(
        '/api/payments/create-intent',
        {
          method: 'POST',
          body: JSON.stringify({ bookingId }),
        },
      ),
  });

  const stripePromise = useMemo(() => {
    const rawKey = intentQuery.data?.publishableKey || import.meta.env['VITE_STRIPE_PUBLISHABLE_KEY'];
    const key = typeof rawKey === 'string' && (rawKey.startsWith('pk_test_') || rawKey.startsWith('pk_live_'))
      ? rawKey
      : null;
    return key ? loadStripe(key) : null;
  }, [intentQuery.data?.publishableKey]);

  useEffect(() => {
    if (!booking?.expiresAt || booking.status !== 'pending') {
      setRemainingSeconds(null);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(booking.expiresAt!).getTime() - Date.now()) / 1000));
      setRemainingSeconds(diff);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [booking?.expiresAt, booking?.status]);

  if (bookingQuery.isLoading) return <PageLoader label="Loading your reservation..." />;
  if (bookingQuery.isError || !booking) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <ErrorBanner
          message={
            bookingQuery.error instanceof ApiClientError
              ? bookingQuery.error.message
              : 'Could not load this reservation.'
          }
        />
      </div>
    );
  }

  if (booking.status === 'confirmed' || booking.status === 'completed') {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-[#8C6D14]" aria-hidden="true" />
        <p className="mt-4 text-xs font-medium text-[#8C6D14]">Reservation Confirmed</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">We look forward to welcoming you.</h1>
        <p className="mt-4 text-sm text-[#5C564D]">
          Booking reference: <strong className="font-mono tabular-nums text-[#1A1815]">{booking.reference}</strong>
        </p>
        <div className="mt-8 border border-[#1A1815]/10 bg-[#EFECE6]/50 p-6 text-left text-sm">
          <p className="font-serif text-2xl text-[#1A1815]">{booking.hotelName}</p>
          <p className="mt-1 text-[#5C564D]">{booking.roomName}</p>
          <p className="mt-3 tabular-nums text-[#5C564D]">
            {formatShortDate(booking.checkIn)} – {formatShortDate(booking.checkOut)} · {booking.guests} guests
          </p>
          <p className="mt-3 border-t border-[#1A1815]/10 pt-3 font-semibold tabular-nums text-[#1A1815]">
            Total paid: {formatUsd(booking.totalCents, true)}
          </p>
        </div>
        <Link
          to="/trips"
          className="mt-8 inline-block bg-[#1A1815] px-7 py-3 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
        >
          View in My Trips
        </Link>
      </div>
    );
  }

  const mm = remainingSeconds !== null ? String(Math.floor(remainingSeconds / 60)).padStart(2, '0') : null;
  const ss = remainingSeconds !== null ? String(remainingSeconds % 60).padStart(2, '0') : null;

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#8C6D14]">
            Reference {booking.reference} · {statusLabel(booking.status)}
          </p>
          <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">Complete your reservation</h1>
        </div>
        {mm && ss && booking.status === 'pending' && (
          <p className="inline-flex items-center gap-2 text-sm tabular-nums text-[#5C564D]">
            <Clock className="h-4 w-4 text-[#8C6D14]" aria-hidden="true" />
            Hold expires in {mm}:{ss}
          </p>
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="border border-[#1A1815]/10 bg-white/60 p-7">
          <h2 className="mb-6 font-serif text-2xl text-[#1A1815]">Payment details</h2>

          {awaitingWebhook ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[#1A1815]">
                Payment submitted. Waiting for signed Stripe confirmation...
              </p>
            </div>
          ) : booking.status !== 'pending' ? (
            <ErrorBanner message={`This reservation is currently '${statusLabel(booking.status)}' and cannot accept payment.`} />
          ) : intentQuery.isLoading ? (
            <p className="text-sm text-[#5C564D]">Preparing secure Stripe checkout...</p>
          ) : intentQuery.isError ? (
            <div className="space-y-4">
              <ErrorBanner
                message={
                  intentQuery.error instanceof ApiClientError
                    ? intentQuery.error.message
                    : 'Secure payment checkout is temporarily unavailable.'
                }
              />
              <p className="text-xs leading-relaxed text-[#5C564D]">
                Your suite remains reserved under reference <span className="font-mono">{booking.reference}</span>. Once
                Stripe test keys are configured on the server, payment confirmation completes strictly via signed Stripe webhook.
              </p>
              <Link
                to="/trips"
                className="inline-block border border-[#1A1815] px-5 py-2.5 text-xs font-medium text-[#1A1815] hover:bg-[#1A1815] hover:text-[#F8F6F2]"
              >
                Go to My Trips
              </Link>
            </div>
          ) : intentQuery.data?.clientSecret && stripePromise ? (
            <Elements stripe={stripePromise} options={{ clientSecret: intentQuery.data.clientSecret }}>
              <StripePaymentForm
                bookingId={booking.id}
                totalCents={booking.totalCents}
                onPaid={() => {
                  setAwaitingWebhook(true);
                  void qc.invalidateQueries({ queryKey: ['booking', bookingId] });
                }}
              />
            </Elements>
          ) : (
            <ErrorBanner message="Publishable Stripe key (VITE_STRIPE_PUBLISHABLE_KEY) is not configured." />
          )}
        </section>

        <aside className="h-fit border border-[#1A1815]/10 bg-[#EFECE6]/55 p-6">
          <div className="aspect-[4/3] overflow-hidden bg-[#EFECE6]">
            <SafeImage
              src={booking.roomImage || booking.hotelImage}
              alt={`${booking.roomName} at ${booking.hotelName}`}
              width={480}
              height={360}
              className="h-full w-full object-cover"
            />
          </div>
          <h2 className="mt-4 font-serif text-2xl text-[#1A1815]">{booking.hotelName}</h2>
          <p className="text-sm text-[#5C564D]">{booking.roomName}</p>
          <p className="mt-2 text-xs tabular-nums text-[#5C564D]">
            {formatShortDate(booking.checkIn)} – {formatShortDate(booking.checkOut)} · {booking.guests} guests
          </p>
          <dl className="mt-5 space-y-2 border-t border-[#1A1815]/10 pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#5C564D]">Subtotal</dt>
              <dd className="tabular-nums">{formatUsd(booking.subtotalCents, true)}</dd>
            </div>
            {booking.discountCents > 0 && (
              <div className="flex justify-between text-[#8C6D14]">
                <dt>Promo ({booking.promoCode})</dt>
                <dd className="tabular-nums">−{formatUsd(booking.discountCents, true)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-[#5C564D]">Taxes (12%)</dt>
              <dd className="tabular-nums">{formatUsd(booking.taxCents, true)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5C564D]">Service fee</dt>
              <dd className="tabular-nums">{formatUsd(booking.serviceFeeCents, true)}</dd>
            </div>
            <div className="flex justify-between border-t border-[#1A1815]/15 pt-3 text-base font-semibold">
              <dt>Total due</dt>
              <dd className="tabular-nums">{formatUsd(booking.totalCents, true)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
