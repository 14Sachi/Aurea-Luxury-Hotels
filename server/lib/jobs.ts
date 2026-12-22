import { and, eq, lt, lte, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { bookings, loyaltyLedger, notifications, users } from '../../src/db/schema.ts';
import { determineLoyaltyTier, POINTS_PER_DOLLAR } from './pricing.ts';

export async function expireStalePendingBookings(): Promise<number> {
  const expired = await db
    .update(bookings)
    .set({
      status: 'expired',
      updatedAt: new Date(),
    })
    .where(and(eq(bookings.status, 'pending'), lte(bookings.expiresAt, new Date())))
    .returning({ id: bookings.id });

  return expired.length;
}

export async function awardLoyaltyPointsForBooking(bookingId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [booking] = await tx
      .select({
        id: bookings.id,
        userId: bookings.userId,
        reference: bookings.reference,
        status: bookings.status,
        subtotalCents: bookings.subtotalCents,
        discountCents: bookings.discountCents,
        loyaltyAwarded: bookings.loyaltyAwarded,
      })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for('update')
      .limit(1);

    if (!booking || booking.status !== 'completed' || booking.loyaltyAwarded) {
      return 0;
    }

    const netSpendCents = Math.max(booking.subtotalCents - booking.discountCents, 0);
    const points = Math.floor((netSpendCents / 100) * POINTS_PER_DOLLAR);

    await tx
      .update(bookings)
      .set({ loyaltyAwarded: true, updatedAt: new Date() })
      .where(eq(bookings.id, booking.id));

    if (points > 0) {
      await tx
        .insert(loyaltyLedger)
        .values({
          userId: booking.userId,
          bookingId: booking.id,
          points,
          reason: `Completed stay ${booking.reference}`,
        })
        .onConflictDoNothing();

      const [updatedUser] = await tx
        .update(users)
        .set({
          loyaltyPoints: sql`${users.loyaltyPoints} + ${points}`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, booking.userId))
        .returning({ id: users.id, loyaltyPoints: users.loyaltyPoints });

      if (updatedUser) {
        const tier = determineLoyaltyTier(updatedUser.loyaltyPoints);
        await tx
          .update(users)
          .set({ loyaltyTier: tier })
          .where(eq(users.id, updatedUser.id));

        await tx.insert(notifications).values({
          userId: booking.userId,
          type: 'loyalty',
          title: `${points} AUREA Points Awarded`,
          message: `Thank you for staying with us (${booking.reference}). You earned ${points} loyalty points.`,
          link: '/profile',
        });
      }
    }

    return points;
  });
}

export async function completeFinishedBookings(): Promise<{ completed: number; pointsAwarded: number }> {
  const todayStr = new Date().toISOString().slice(0, 10);

  const candidates = await db
    .update(bookings)
    .set({
      status: 'completed',
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(bookings.status, 'confirmed'), lt(bookings.checkOut, todayStr)))
    .returning({ id: bookings.id });

  let pointsAwarded = 0;
  for (const row of candidates) {
    pointsAwarded += await awardLoyaltyPointsForBooking(row.id);
  }

  // Also ensure any previously completed bookings missing loyalty awards receive them
  const missed = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.status, 'completed'), eq(bookings.loyaltyAwarded, false)));

  for (const row of missed) {
    pointsAwarded += await awardLoyaltyPointsForBooking(row.id);
  }

  return { completed: candidates.length, pointsAwarded };
}
