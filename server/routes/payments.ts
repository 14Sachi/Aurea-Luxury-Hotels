import { Router, type Request, type Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import Stripe from 'stripe';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { bookings, notifications, payments, promoCodes, webhookEvents } from '../../src/db/schema.ts';
import { getEnv } from '../env.ts';
import { ApiError, asyncHandler, extractPgErrorCode } from '../errors.ts';
import { isUuid } from '../lib/bookings.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { paymentRateLimiter } from '../middleware/rateLimit.ts';

import { issueStripeRefund, type RefundOutcome, type StripeRefundClient } from '../lib/refunds.ts';

const createIntentSchema = z.object({
  bookingId: z.string().refine(isUuid, 'bookingId must be a valid UUID.'),
});

function getStripeClient(): Stripe {
  const env = getEnv();
  if (!env.stripeSecretKey) {
    throw new ApiError(
      503,
      'Stripe test payments are not configured on this server (missing STRIPE_SECRET_KEY).',
      'PAYMENTS_UNAVAILABLE',
    );
  }
  return new Stripe(env.stripeSecretKey);
}

export interface WebhookProcessResult {
  duplicate: boolean;
  action:
    | 'ignored'
    | 'confirmed'
    | 'conflict_refund_attempted'
    | 'amount_mismatch'
    | 'payment_failed'
    | 'refunded';
  refund?: RefundOutcome;
}

/**
 * Processes an already-verified Stripe webhook event inside PostgreSQL.
 * Production callers must pass events verified via stripe.webhooks.constructEvent.
 */
export async function processStripeWebhookEvent(
  event: Stripe.Event,
  options?: { stripeClient?: StripeRefundClient | null },
): Promise<WebhookProcessResult> {
  let pendingConflictRefund: {
    paymentIntentId: string;
    bookingId: string;
    bookingReference: string;
    userId: number;
  } | null = null;

  let result: WebhookProcessResult = { duplicate: false, action: 'ignored' };

  await db.transaction(async (tx) => {
    // Idempotency guard against retried webhooks
    const inserted = await tx
      .insert(webhookEvents)
      .values({
        provider: 'stripe',
        eventId: event.id,
        eventType: event.type,
      })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });

    if (inserted.length === 0) {
      result = { duplicate: true, action: 'ignored' };
      return;
    }

    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object as Stripe.PaymentIntent;
      const bookingId = intent.metadata['bookingId'];
      if (!bookingId || !isUuid(bookingId)) return;

      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, bookingId))
        .for('update')
        .limit(1);

      if (!booking) return;

      await tx
        .update(payments)
        .set({ status: 'succeeded', updatedAt: new Date() })
        .where(eq(payments.stripePaymentIntentId, intent.id));

      if (booking.status !== 'pending') {
        return;
      }

      if (booking.totalCents !== intent.amount_received) {
        result = { duplicate: false, action: 'amount_mismatch' };
        return;
      }

      try {
        // Nested transaction emits a PostgreSQL SAVEPOINT so a 23P01 exclusion error
        // does not abort the outer webhook transaction.
        await tx.transaction(async (sp) => {
          await sp
            .update(bookings)
            .set({ status: 'confirmed', expiresAt: null, updatedAt: new Date() })
            .where(eq(bookings.id, booking.id));
        });

        if (booking.promoCode) {
          await tx
            .update(promoCodes)
            .set({ timesUsed: sql`${promoCodes.timesUsed} + 1` })
            .where(eq(promoCodes.code, booking.promoCode));
        }

        await tx.insert(notifications).values({
          userId: booking.userId,
          type: 'payment',
          title: 'Reservation Confirmed',
          message: `Payment received for booking ${booking.reference}. We look forward to welcoming you.`,
          link: '/trips',
        });

        result = { duplicate: false, action: 'confirmed' };
      } catch (err) {
        if (extractPgErrorCode(err) === '23P01') {
          await tx
            .update(bookings)
            .set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() })
            .where(eq(bookings.id, booking.id));

          pendingConflictRefund = {
            paymentIntentId: intent.id,
            bookingId: booking.id,
            bookingReference: booking.reference,
            userId: booking.userId,
          };
        } else {
          throw err;
        }
      }
    } else if (event.type === 'payment_intent.payment_failed') {
      const intent = event.data.object as Stripe.PaymentIntent;
      await tx
        .update(payments)
        .set({
          status: 'failed',
          failureReason: intent.last_payment_error?.message ?? 'Payment failed',
          updatedAt: new Date(),
        })
        .where(eq(payments.stripePaymentIntentId, intent.id));
      result = { duplicate: false, action: 'payment_failed' };
    } else if (event.type === 'charge.refunded') {
      const charge = event.data.object as Stripe.Charge;
      const paymentIntentId =
        typeof charge.payment_intent === 'string'
          ? charge.payment_intent
          : charge.payment_intent?.id ?? null;
      if (paymentIntentId) {
        const updatedPayments = await tx
          .update(payments)
          .set({ status: 'refunded', updatedAt: new Date() })
          .where(eq(payments.stripePaymentIntentId, paymentIntentId))
          .returning({ id: payments.id });
        if (updatedPayments.length > 0) {
          result = { duplicate: false, action: 'refunded' };
        }
      }
    }
  });

  // Perform external Stripe refund call strictly after releasing DB transaction locks.
  if (pendingConflictRefund !== null) {
    const conflict = pendingConflictRefund as {
      paymentIntentId: string;
      bookingId: string;
      bookingReference: string;
      userId: number;
    };
    const refund = await issueStripeRefund({
      paymentIntentId: conflict.paymentIntentId,
      bookingId: conflict.bookingId,
      bookingReference: conflict.bookingReference,
      userId: conflict.userId,
      reason: 'duplicate',
      stripeClient: options?.stripeClient,
    });
    return {
      duplicate: false,
      action: 'conflict_refund_attempted',
      refund,
    };
  }

  return result;
}

/**
 * Stripe Webhook Handler — MUST be mounted with express.raw({ type: 'application/json' })
 * before express.json(). This is the ONLY code path allowed to mark a booking confirmed/paid.
 */
export async function handleStripeWebhook(req: Request, res: Response): Promise<void> {
  const env = getEnv();
  if (!env.stripeSecretKey || !env.stripeWebhookSecret) {
    res.status(503).json({ error: 'Stripe webhook is not configured.' });
    return;
  }

  const signature = req.headers['stripe-signature'];
  if (!signature || typeof signature !== 'string') {
    res.status(400).json({ error: 'Missing stripe-signature header.' });
    return;
  }

  const stripe = new Stripe(env.stripeSecretKey);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body as Buffer, signature, env.stripeWebhookSecret);
  } catch (err) {
    console.error('Stripe webhook signature verification failed:', err);
    res.status(400).json({ error: 'Invalid webhook signature.' });
    return;
  }

  try {
    await processStripeWebhookEvent(event, { stripeClient: stripe });
    res.json({ received: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
}

const router = Router();
router.use(paymentRateLimiter);

router.post(
  '/create-intent',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const { bookingId } = createIntentSchema.parse(req.body);
    const stripe = getStripeClient();
    const env = getEnv();

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      throw new ApiError(404, 'Booking not found.', 'NOT_FOUND');
    }
    if (booking.userId !== req.user!.id) {
      throw new ApiError(403, 'You do not have permission to pay for this booking.', 'FORBIDDEN');
    }
    if (booking.status !== 'pending') {
      throw new ApiError(409, `Booking cannot be paid while status is '${booking.status}'.`, 'INVALID_STATE');
    }
    if (booking.expiresAt && booking.expiresAt.getTime() <= Date.now()) {
      await db
        .update(bookings)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(eq(bookings.id, booking.id));
      throw new ApiError(409, 'Booking hold expired. Please create a new reservation.', 'BOOKING_EXPIRED');
    }

    // Reuse existing pending intent for the same booking if already created
    const [existingPayment] = await db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, booking.id))
      .limit(1);

    if (existingPayment?.stripePaymentIntentId && existingPayment.status === 'pending') {
      const existingIntent = await stripe.paymentIntents.retrieve(existingPayment.stripePaymentIntentId);
      if (existingIntent.client_secret && existingIntent.status !== 'canceled') {
        res.json({
          clientSecret: existingIntent.client_secret,
          publishableKey: env.stripePublishableKey,
          amountCents: booking.totalCents,
          currency: booking.currency,
        });
        return;
      }
    }

    const intent = await stripe.paymentIntents.create({
      amount: booking.totalCents,
      currency: booking.currency.toLowerCase(),
      automatic_payment_methods: { enabled: true },
      metadata: {
        bookingId: booking.id,
        reference: booking.reference,
        userId: String(booking.userId),
      },
    });

    await db.insert(payments).values({
      bookingId: booking.id,
      provider: 'stripe',
      stripePaymentIntentId: intent.id,
      amountCents: booking.totalCents,
      currency: booking.currency,
      status: 'pending',
    });

    res.status(201).json({
      clientSecret: intent.client_secret,
      publishableKey: env.stripePublishableKey,
      amountCents: booking.totalCents,
      currency: booking.currency,
    });
  }),
);

export default router;
