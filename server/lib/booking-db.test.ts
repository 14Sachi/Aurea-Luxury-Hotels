import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type Stripe from 'stripe';

const hasDatabase = Boolean(process.env['DATABASE_URL']?.trim());

function isoDaysFromNow(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function withServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const { createApiApp } = await import('../app.ts');
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

async function createTestUser(tag: string) {
  const { db } = await import('../../src/db/index.ts');
  const { users } = await import('../../src/db/schema.ts');
  const { signAccessToken } = await import('../middleware/auth.ts');
  const email = `p3-test-${tag}-${crypto.randomBytes(4).toString('hex')}@aurea.local`;
  const [user] = await db
    .insert(users)
    .values({
      email,
      fullName: `P3 Test ${tag}`,
      role: 'guest',
    })
    .returning();
  const token = signAccessToken(user.id);
  return { user, token };
}

async function pickFirstRoom() {
  const { db } = await import('../../src/db/index.ts');
  const { rooms } = await import('../../src/db/schema.ts');
  const { eq } = await import('drizzle-orm');
  const [room] = await db.select().from(rooms).where(eq(rooms.active, true)).limit(1);
  assert.ok(room, 'Seeded room must exist for DB integration tests');
  return room;
}

async function cleanupTestArtifacts(userIds: number[], eventIds: string[] = []) {
  const { db } = await import('../../src/db/index.ts');
  const { bookings, notifications, loyaltyLedger, payments, users, webhookEvents } = await import(
    '../../src/db/schema.ts'
  );
  const { inArray } = await import('drizzle-orm');

  if (eventIds.length > 0) {
    await db.delete(webhookEvents).where(inArray(webhookEvents.eventId, eventIds));
  }
  if (userIds.length > 0) {
    const userBookings = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(inArray(bookings.userId, userIds));
    const bookingIds = userBookings.map((b) => b.id);
    if (bookingIds.length > 0) {
      await db.delete(payments).where(inArray(payments.bookingId, bookingIds));
      await db.delete(loyaltyLedger).where(inArray(loyaltyLedger.bookingId, bookingIds));
      await db.delete(bookings).where(inArray(bookings.id, bookingIds));
    }
    await db.delete(notifications).where(inArray(notifications.userId, userIds));
    await db.delete(users).where(inArray(users.id, userIds));
  }
}

test('concurrent double-booking allows exactly one hold and rejects overlap with 409', { skip: !hasDatabase }, async () => {
  const { user: u1, token: t1 } = await createTestUser('conc-a');
  const { user: u2, token: t2 } = await createTestUser('conc-b');
  const room = await pickFirstRoom();
  const checkIn = isoDaysFromNow(90);
  const checkOut = isoDaysFromNow(93);

  try {
    await withServer(async (baseUrl) => {
      const payload = {
        hotelId: room.hotelId,
        roomId: room.id,
        checkIn,
        checkOut,
        guests: 1,
      };
      const [r1, r2] = await Promise.all([
        fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
          body: JSON.stringify(payload),
        }),
        fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t2}` },
          body: JSON.stringify(payload),
        }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 409]);
      const conflictRes = r1.status === 409 ? r1 : r2;
      const body = (await conflictRes.json()) as { code: string };
      assert.equal(body.code, 'BOOKING_OVERLAP');
    });
  } finally {
    await cleanupTestArtifacts([u1.id, u2.id]);
  }
});

test('PostgreSQL bookings_no_overlap exclusion guard raises 23P01 on overlapping confirmed stays', { skip: !hasDatabase }, async () => {
  const { db } = await import('../../src/db/index.ts');
  const { bookings } = await import('../../src/db/schema.ts');
  const { extractPgErrorCode } = await import('../errors.ts');
  const { generateBookingReference } = await import('../lib/crypto.ts');

  const { user } = await createTestUser('excl');
  const room = await pickFirstRoom();
  const checkIn = isoDaysFromNow(110);
  const checkOut = isoDaysFromNow(113);

  try {
    await db.insert(bookings).values({
      reference: generateBookingReference(),
      userId: user.id,
      hotelId: room.hotelId,
      roomId: room.id,
      checkIn,
      checkOut,
      guests: 1,
      status: 'confirmed',
      subtotalCents: 100000,
      taxCents: 12000,
      serviceFeeCents: 4500,
      totalCents: 116500,
    });

    let caughtCode: string | null = null;
    try {
      await db.insert(bookings).values({
        reference: generateBookingReference(),
        userId: user.id,
        hotelId: room.hotelId,
        roomId: room.id,
        checkIn: isoDaysFromNow(111),
        checkOut: isoDaysFromNow(114),
        guests: 1,
        status: 'confirmed',
        subtotalCents: 100000,
        taxCents: 12000,
        serviceFeeCents: 4500,
        totalCents: 116500,
      });
    } catch (err) {
      caughtCode = extractPgErrorCode(err) ?? null;
    }
    assert.equal(caughtCode, '23P01');
  } finally {
    await cleanupTestArtifacts([user.id]);
  }
});

test('expired 15-minute pending hold transitions to expired and releases room dates', { skip: !hasDatabase }, async () => {
  const { db } = await import('../../src/db/index.ts');
  const { bookings } = await import('../../src/db/schema.ts');
  const { eq } = await import('drizzle-orm');
  const { expireStalePendingBookings } = await import('./jobs.ts');

  const { user, token } = await createTestUser('expiry');
  const room = await pickFirstRoom();
  const checkIn = isoDaysFromNow(130);
  const checkOut = isoDaysFromNow(132);

  try {
    await withServer(async (baseUrl) => {
      const firstRes = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hotelId: room.hotelId, roomId: room.id, checkIn, checkOut, guests: 1 }),
      });
      assert.equal(firstRes.status, 201);
      const firstBody = (await firstRes.json()) as { booking: { id: string } };

      await db
        .update(bookings)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(bookings.id, firstBody.booking.id));

      const expiredCount = await expireStalePendingBookings();
      assert.ok(expiredCount >= 1);

      const [reloaded] = await db
        .select({ status: bookings.status })
        .from(bookings)
        .where(eq(bookings.id, firstBody.booking.id))
        .limit(1);
      assert.equal(reloaded.status, 'expired');

      const secondRes = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hotelId: room.hotelId, roomId: room.id, checkIn, checkOut, guests: 1 }),
      });
      assert.equal(secondRes.status, 201);
    });
  } finally {
    await cleanupTestArtifacts([user.id]);
  }
});

test('completeFinishedBookings marks past confirmed stays completed and awards loyalty once', { skip: !hasDatabase }, async () => {
  const { db } = await import('../../src/db/index.ts');
  const { bookings, loyaltyLedger, users } = await import('../../src/db/schema.ts');
  const { eq } = await import('drizzle-orm');
  const { generateBookingReference } = await import('../lib/crypto.ts');
  const { awardLoyaltyPointsForBooking, completeFinishedBookings } = await import('./jobs.ts');

  const { user } = await createTestUser('loyalty');
  const room = await pickFirstRoom();

  try {
    const [stay] = await db
      .insert(bookings)
      .values({
        reference: generateBookingReference(),
        userId: user.id,
        hotelId: room.hotelId,
        roomId: room.id,
        checkIn: isoDaysFromNow(-10),
        checkOut: isoDaysFromNow(-7),
        guests: 1,
        status: 'confirmed',
        subtotalCents: 120000,
        discountCents: 20000,
        taxCents: 12000,
        serviceFeeCents: 4500,
        totalCents: 116500,
      })
      .returning();

    const firstSweep = await completeFinishedBookings();
    assert.ok(firstSweep.completed >= 1);
    assert.ok(firstSweep.pointsAwarded > 0);

    const replayPoints = await awardLoyaltyPointsForBooking(stay.id);
    assert.equal(replayPoints, 0);

    const [updatedUser] = await db
      .select({ loyaltyPoints: users.loyaltyPoints })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    assert.equal(updatedUser.loyaltyPoints, 2000); // $1,000 net * 2 pts/$ (POINTS_PER_DOLLAR)

    const ledgerRows = await db
      .select({ id: loyaltyLedger.id })
      .from(loyaltyLedger)
      .where(eq(loyaltyLedger.bookingId, stay.id));
    assert.equal(ledgerRows.length, 1);
  } finally {
    await cleanupTestArtifacts([user.id]);
  }
});

test('Stripe webhook confirms booking idempotently, ignores amount mismatch, handles refunds, and auto-refunds 23P01 conflicts', { skip: !hasDatabase }, async () => {
  const { db } = await import('../../src/db/index.ts');
  const { bookings, notifications, payments } = await import('../../src/db/schema.ts');
  const { eq } = await import('drizzle-orm');
  const { generateBookingReference } = await import('../lib/crypto.ts');
  const { processStripeWebhookEvent } = await import('../routes/payments.ts');
  const { cancelBookingWithRefund } = await import('../routes/bookings.ts');

  const { user } = await createTestUser('webhook');
  const room = await pickFirstRoom();
  const suffix = crypto.randomBytes(4).toString('hex');
  const eventIds: string[] = [];

  const refundCalls: Array<{ paymentIntent: string; reason?: string; idempotencyKey?: string }> = [];
  const fakeStripe = {
    refunds: {
      create: async (
        params: { payment_intent: string; reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer' },
        options?: { idempotencyKey?: string },
      ) => {
        refundCalls.push({
          paymentIntent: params.payment_intent,
          reason: params.reason,
          idempotencyKey: options?.idempotencyKey,
        });
        return { id: `re_test_${refundCalls.length}`, status: 'succeeded' };
      },
    },
  };

  try {
    // 1. Amount mismatch does NOT confirm
    const [b1] = await db
      .insert(bookings)
      .values({
        reference: generateBookingReference(),
        userId: user.id,
        hotelId: room.hotelId,
        roomId: room.id,
        checkIn: isoDaysFromNow(160),
        checkOut: isoDaysFromNow(162),
        guests: 1,
        status: 'pending',
        subtotalCents: 100000,
        taxCents: 12000,
        serviceFeeCents: 4500,
        totalCents: 116500,
        expiresAt: new Date(Date.now() + 15 * 60_000),
      })
      .returning();

    const pi1 = `pi_test_1_${suffix}`;
    await db.insert(payments).values({
      bookingId: b1.id,
      stripePaymentIntentId: pi1,
      amountCents: b1.totalCents,
      status: 'pending',
    });

    const mismatchId = `evt_mismatch_${suffix}`;
    eventIds.push(mismatchId);
    const mismatchRes = await processStripeWebhookEvent(
      {
        id: mismatchId,
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: pi1,
            amount_received: 50000,
            metadata: { bookingId: b1.id },
          } as unknown as Stripe.PaymentIntent,
        },
      } as Stripe.Event,
      { stripeClient: fakeStripe },
    );
    assert.equal(mismatchRes.action, 'amount_mismatch');
    const [b1AfterMismatch] = await db.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, b1.id));
    assert.equal(b1AfterMismatch.status, 'pending');

    // 2. Valid amount confirms booking and duplicate event replay is idempotent
    const okId = `evt_ok_${suffix}`;
    eventIds.push(okId);
    const okEvent = {
      id: okId,
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: pi1,
          amount_received: b1.totalCents,
          metadata: { bookingId: b1.id },
        } as unknown as Stripe.PaymentIntent,
      },
    } as Stripe.Event;

    const firstConfirm = await processStripeWebhookEvent(okEvent, { stripeClient: fakeStripe });
    assert.equal(firstConfirm.action, 'confirmed');
    assert.equal(firstConfirm.duplicate, false);

    const dupConfirm = await processStripeWebhookEvent(okEvent, { stripeClient: fakeStripe });
    assert.equal(dupConfirm.duplicate, true);

    const [b1Confirmed] = await db.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, b1.id));
    assert.equal(b1Confirmed.status, 'confirmed');
    const userNotes = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.userId, user.id));
    assert.equal(userNotes.length, 1);

    // 3. Cancel confirmed paid booking triggers auto-refund & marks payment refunded
    const cancelResult = await cancelBookingWithRefund({
      bookingId: b1.id,
      actorUserId: user.id,
      actorRole: 'guest',
      stripeClient: fakeStripe,
    });
    assert.equal(cancelResult.booking.status, 'cancelled');
    assert.equal(cancelResult.refund?.refunded, true);
    assert.equal(refundCalls[0]?.reason, 'requested_by_customer');
    assert.equal(refundCalls[0]?.idempotencyKey, `refund-${b1.id}-${pi1}`);

    const [p1Refunded] = await db.select({ status: payments.status }).from(payments).where(eq(payments.stripePaymentIntentId, pi1));
    assert.equal(p1Refunded.status, 'refunded');

    // 4. 23P01 overlap conflict inside payment_intent.succeeded triggers savepoint + auto-refund
    await db.insert(bookings).values({
      reference: generateBookingReference(),
      userId: user.id,
      hotelId: room.hotelId,
      roomId: room.id,
      checkIn: isoDaysFromNow(180),
      checkOut: isoDaysFromNow(183),
      guests: 1,
      status: 'confirmed',
      subtotalCents: 100000,
      taxCents: 12000,
      serviceFeeCents: 4500,
      totalCents: 116500,
    });

    const [bConflict] = await db
      .insert(bookings)
      .values({
        reference: generateBookingReference(),
        userId: user.id,
        hotelId: room.hotelId,
        roomId: room.id,
        checkIn: isoDaysFromNow(181),
        checkOut: isoDaysFromNow(184),
        guests: 1,
        status: 'pending',
        subtotalCents: 100000,
        taxCents: 12000,
        serviceFeeCents: 4500,
        totalCents: 116500,
        expiresAt: new Date(Date.now() + 15 * 60_000),
      })
      .returning();

    const piConflict = `pi_conflict_${suffix}`;
    await db.insert(payments).values({
      bookingId: bConflict.id,
      stripePaymentIntentId: piConflict,
      amountCents: bConflict.totalCents,
      status: 'pending',
    });

    const conflictEventId = `evt_conflict_${suffix}`;
    eventIds.push(conflictEventId);
    const conflictRes = await processStripeWebhookEvent(
      {
        id: conflictEventId,
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: piConflict,
            amount_received: bConflict.totalCents,
            metadata: { bookingId: bConflict.id },
          } as unknown as Stripe.PaymentIntent,
        },
      } as Stripe.Event,
      { stripeClient: fakeStripe },
    );
    assert.equal(conflictRes.action, 'conflict_refund_attempted');
    assert.equal(conflictRes.refund?.refunded, true);
    assert.equal(refundCalls[1]?.reason, 'duplicate');

    const [bConflictAfter] = await db.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, bConflict.id));
    assert.equal(bConflictAfter.status, 'cancelled');
    const [pConflictAfter] = await db.select({ status: payments.status }).from(payments).where(eq(payments.stripePaymentIntentId, piConflict));
    assert.equal(pConflictAfter.status, 'refunded');

    // 5. charge.refunded webhook marks payment refunded idempotently
    const piCharge = `pi_charge_${suffix}`;
    await db.insert(payments).values({
      bookingId: b1.id,
      stripePaymentIntentId: piCharge,
      amountCents: b1.totalCents,
      status: 'succeeded',
    });
    const chargeEvtId = `evt_charge_ref_${suffix}`;
    eventIds.push(chargeEvtId);
    const chargeRes = await processStripeWebhookEvent(
      {
        id: chargeEvtId,
        type: 'charge.refunded',
        data: {
          object: {
            payment_intent: piCharge,
          } as unknown as Stripe.Charge,
        },
      } as Stripe.Event,
      { stripeClient: fakeStripe },
    );
    assert.equal(chargeRes.action, 'refunded');
    const [pChargeAfter] = await db.select({ status: payments.status }).from(payments).where(eq(payments.stripePaymentIntentId, piCharge));
    assert.equal(pChargeAfter.status, 'refunded');
  } finally {
    await cleanupTestArtifacts([user.id], eventIds);
  }
});

test('webhook endpoint rejects missing signature and demo login returns 403 when disabled', { skip: !hasDatabase }, async () => {
  await withServer(async (baseUrl) => {
    const webhookRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'evt_unsigned', type: 'payment_intent.succeeded' }),
    });
    // 503 when Stripe secrets are unset, 400 when secrets exist and signature is missing — never 200
    assert.ok(webhookRes.status === 400 || webhookRes.status === 503);

    const cfgRes = await fetch(`${baseUrl}/api/auth/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = (await cfgRes.json()) as { demoLoginEnabled: boolean };
    assert.equal(cfg.demoLoginEnabled, false);

    const demoRes = await fetch(`${baseUrl}/api/auth/demo`, { method: 'POST' });
    assert.equal(demoRes.status, 403);
  });
});
