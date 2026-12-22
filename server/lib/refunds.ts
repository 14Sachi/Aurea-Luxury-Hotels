import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { db } from '../../src/db/index.ts';
import { notifications, payments } from '../../src/db/schema.ts';
import { getEnv } from '../env.ts';

export interface StripeRefundClient {
  refunds: {
    create: (
      params: {
        payment_intent: string;
        reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer';
        metadata?: Record<string, string>;
      },
      options?: { idempotencyKey?: string },
    ) => Promise<{ id: string; status: string | null }>;
  };
}

export interface RefundOutcome {
  refunded: boolean;
  refundId?: string;
  skippedReason?: 'no_stripe_config' | 'no_payment_intent' | 'stripe_error';
}

/**
 * Issues a Stripe refund for a captured PaymentIntent with a deterministic idempotency key.
 * Always call this OUTSIDE any database transaction holding row locks.
 */
export async function issueStripeRefund(params: {
  paymentIntentId: string | null | undefined;
  bookingId: string;
  bookingReference: string;
  userId: number;
  reason: 'duplicate' | 'requested_by_customer';
  stripeClient?: StripeRefundClient | null;
}): Promise<RefundOutcome> {
  if (!params.paymentIntentId) {
    return { refunded: false, skippedReason: 'no_payment_intent' };
  }

  let client = params.stripeClient ?? null;
  if (!client) {
    const env = getEnv();
    if (!env.stripeSecretKey) {
      await db.insert(notifications).values({
        userId: params.userId,
        type: 'payment',
        title: 'Refund Pending Concierge Review',
        message: `Reservation ${params.bookingReference} was cancelled. Automatic Stripe refunds are unavailable on this environment; concierge will process your refund manually.`,
        link: '/trips',
      });
      return { refunded: false, skippedReason: 'no_stripe_config' };
    }
    client = new Stripe(env.stripeSecretKey);
  }

  const idempotencyKey = `refund-${params.bookingId}-${params.paymentIntentId}`;

  try {
    const refund = await client.refunds.create(
      {
        payment_intent: params.paymentIntentId,
        reason: params.reason,
        metadata: {
          bookingId: params.bookingId,
          reference: params.bookingReference,
        },
      },
      { idempotencyKey },
    );

    await db
      .update(payments)
      .set({ status: 'refunded', updatedAt: new Date() })
      .where(eq(payments.stripePaymentIntentId, params.paymentIntentId));

    const message =
      params.reason === 'duplicate'
        ? `Your payment for ${params.bookingReference} was automatically refunded because those dates were reserved just moments earlier.`
        : `Your payment for cancelled reservation ${params.bookingReference} has been refunded.`;

    await db.insert(notifications).values({
      userId: params.userId,
      type: 'payment',
      title: 'Refund Issued',
      message,
      link: '/trips',
    });

    return { refunded: true, refundId: refund.id };
  } catch (err) {
    console.error(`Stripe refund failed for booking ${params.bookingReference}:`, err);
    await db.insert(notifications).values({
      userId: params.userId,
      type: 'payment',
      title: 'Refund Requires Attention',
      message: `We could not automatically refund ${params.bookingReference}. Concierge has been alerted to complete your refund.`,
      link: '/trips',
    });
    return { refunded: false, skippedReason: 'stripe_error' };
  }
}
