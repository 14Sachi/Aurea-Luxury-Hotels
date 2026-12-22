import { Router } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { bookings, hotels, notifications, payments, promoCodes, reviews, rooms } from '../../src/db/schema.ts';
import { ApiError, asyncHandler, extractPgErrorCode } from '../errors.ts';
import {
  computeHoldExpiry,
  isUuid,
  validateBookingDates,
} from '../lib/bookings.ts';
import { generateBookingReference } from '../lib/crypto.ts';
import { calculatePriceBreakdown } from '../lib/pricing.ts';
import { issueStripeRefund, type RefundOutcome, type StripeRefundClient } from '../lib/refunds.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const quoteSchema = z.object({
  hotelId: z.number().int().positive(),
  roomId: z.number().int().positive(),
  checkIn: z.string().trim(),
  checkOut: z.string().trim(),
  guests: z.number().int().min(1).max(20),
  promoCode: z.string().trim().max(40).optional(),
});

const createBookingSchema = quoteSchema.extend({
  specialRequests: z.string().trim().max(500).optional(),
});

const router = Router();

router.post(
  '/quote',
  asyncHandler(async (req, res) => {
    const body = quoteSchema.parse(req.body);
    const dateCheck = validateBookingDates(body.checkIn, body.checkOut);
    if (!dateCheck.ok) {
      throw new ApiError(400, dateCheck.message, 'INVALID_DATES');
    }

    const [room] = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.id, body.roomId), eq(rooms.hotelId, body.hotelId), eq(rooms.active, true)))
      .limit(1);
    if (!room) throw new ApiError(404, 'Room not found.', 'NOT_FOUND');

    if (body.guests > room.maxGuests) {
      throw new ApiError(400, `Room accommodates up to ${room.maxGuests} guests.`, 'CAPACITY_EXCEEDED');
    }

    let promoRule = null;
    if (body.promoCode) {
      const [found] = await db
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.code, body.promoCode.toUpperCase()))
        .limit(1);
      if (!found) {
        throw new ApiError(400, 'Promo code was not found.', 'PROMO_NOT_FOUND');
      }
      promoRule = found;
    }

    const calc = calculatePriceBreakdown(room.pricePerNightCents, dateCheck.nights, promoRule);
    if (!calc.ok) {
      throw new ApiError(400, calc.error.message, calc.error.code);
    }

    res.json({ quote: calc.value });
  }),
);

router.post(
  '/',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = createBookingSchema.parse(req.body);
    const dateCheck = validateBookingDates(body.checkIn, body.checkOut);
    if (!dateCheck.ok) {
      throw new ApiError(400, dateCheck.message, 'INVALID_DATES');
    }

    const userId = req.user!.id;

    const createdBooking = await db.transaction(async (tx) => {
      // Lock the room row to serialize concurrent booking checks
      const [room] = await tx
        .select()
        .from(rooms)
        .where(and(eq(rooms.id, body.roomId), eq(rooms.hotelId, body.hotelId), eq(rooms.active, true)))
        .for('update')
        .limit(1);

      if (!room) {
        throw new ApiError(404, 'Room not found.', 'NOT_FOUND');
      }

      if (body.guests > room.maxGuests) {
        throw new ApiError(
          400,
          `This room accommodates a maximum of ${room.maxGuests} guests.`,
          'CAPACITY_EXCEEDED',
        );
      }

      const [hotel] = await tx
        .select({ id: hotels.id, name: hotels.name, active: hotels.active })
        .from(hotels)
        .where(and(eq(hotels.id, body.hotelId), eq(hotels.active, true)))
        .limit(1);

      if (!hotel) {
        throw new ApiError(404, 'Hotel not found.', 'NOT_FOUND');
      }

      // Check overlapping confirmed/completed stays OR active unexpired pending holds
      const overlaps = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.roomId, room.id),
            sql`(status IN ('confirmed', 'completed') OR (status = 'pending' AND expires_at > NOW()))`,
            sql`daterange(check_in, check_out, '[)') && daterange(${body.checkIn}::date, ${body.checkOut}::date, '[)')`,
          ),
        )
        .limit(1);

      if (overlaps.length > 0) {
        throw new ApiError(
          409,
          'Selected dates are unavailable for this room. Please choose different dates.',
          'BOOKING_OVERLAP',
        );
      }

      // Validate optional promo code strictly server-side
      let promoRule = null;
      if (body.promoCode) {
        const [found] = await tx
          .select()
          .from(promoCodes)
          .where(eq(promoCodes.code, body.promoCode.toUpperCase()))
          .for('update')
          .limit(1);
        if (!found) {
          throw new ApiError(400, 'Promo code was not found.', 'PROMO_NOT_FOUND');
        }
        promoRule = found;
      }

      const calc = calculatePriceBreakdown(room.pricePerNightCents, dateCheck.nights, promoRule);
      if (!calc.ok) {
        throw new ApiError(400, calc.error.message, calc.error.code);
      }

      const expiresAt = computeHoldExpiry();

      // Retry reference generation up to 5 times on unique constraint collision (23505)
      let inserted: typeof bookings.$inferSelect | null = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const reference = generateBookingReference();
        try {
          const [row] = await tx
            .insert(bookings)
            .values({
              reference,
              userId,
              hotelId: hotel.id,
              roomId: room.id,
              checkIn: body.checkIn,
              checkOut: body.checkOut,
              guests: body.guests,
              status: 'pending',
              currency: 'USD',
              subtotalCents: calc.value.subtotalCents,
              promoCode: calc.value.promoCode,
              discountCents: calc.value.discountCents,
              taxCents: calc.value.taxCents,
              serviceFeeCents: calc.value.serviceFeeCents,
              totalCents: calc.value.totalCents,
              specialRequests: body.specialRequests ?? null,
              expiresAt,
            })
            .returning();
          inserted = row;
          break;
        } catch (err) {
          if (extractPgErrorCode(err) === '23505' && attempt < 4) {
            continue;
          }
          throw err;
        }
      }

      if (!inserted) {
        throw new ApiError(500, 'Could not generate a unique booking reference.', 'REFERENCE_ERROR');
      }

      await tx.insert(notifications).values({
        userId,
        type: 'booking',
        title: 'Reservation Held',
        message: `Your room at ${hotel.name} (${inserted.reference}) is held for 15 minutes while you complete checkout.`,
        link: `/checkout/${inserted.id}`,
      });

      return inserted;
    });

    res.status(201).json({ booking: createdBooking });
  }),
);

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const rows = await db
      .select({
        id: bookings.id,
        reference: bookings.reference,
        status: bookings.status,
        checkIn: bookings.checkIn,
        checkOut: bookings.checkOut,
        guests: bookings.guests,
        subtotalCents: bookings.subtotalCents,
        promoCode: bookings.promoCode,
        discountCents: bookings.discountCents,
        taxCents: bookings.taxCents,
        serviceFeeCents: bookings.serviceFeeCents,
        totalCents: bookings.totalCents,
        currency: bookings.currency,
        expiresAt: bookings.expiresAt,
        createdAt: bookings.createdAt,
        hotelId: hotels.id,
        hotelName: hotels.name,
        hotelDestination: hotels.destination,
        hotelImage: hotels.heroImage,
        roomId: rooms.id,
        roomName: rooms.name,
        reviewId: reviews.id,
      })
      .from(bookings)
      .innerJoin(hotels, eq(bookings.hotelId, hotels.id))
      .innerJoin(rooms, eq(bookings.roomId, rooms.id))
      .leftJoin(reviews, eq(reviews.bookingId, bookings.id))
      .where(eq(bookings.userId, userId))
      .orderBy(desc(bookings.createdAt));

    res.json({
      data: rows.map((r) => ({
        ...r,
        canReview: r.status === 'completed' && r.reviewId === null,
      })),
    });
  }),
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const bookingId = req.params['id'] ?? '';
    if (!isUuid(bookingId)) {
      throw new ApiError(400, 'Booking ID must be a valid UUID.', 'INVALID_UUID');
    }

    const [row] = await db
      .select({
        id: bookings.id,
        reference: bookings.reference,
        userId: bookings.userId,
        status: bookings.status,
        checkIn: bookings.checkIn,
        checkOut: bookings.checkOut,
        guests: bookings.guests,
        subtotalCents: bookings.subtotalCents,
        promoCode: bookings.promoCode,
        discountCents: bookings.discountCents,
        taxCents: bookings.taxCents,
        serviceFeeCents: bookings.serviceFeeCents,
        totalCents: bookings.totalCents,
        currency: bookings.currency,
        specialRequests: bookings.specialRequests,
        expiresAt: bookings.expiresAt,
        createdAt: bookings.createdAt,
        hotelId: hotels.id,
        hotelName: hotels.name,
        hotelDestination: hotels.destination,
        hotelCity: hotels.city,
        hotelCountry: hotels.country,
        hotelImage: hotels.heroImage,
        roomId: rooms.id,
        roomName: rooms.name,
        roomImage: rooms.imageUrl,
      })
      .from(bookings)
      .innerJoin(hotels, eq(bookings.hotelId, hotels.id))
      .innerJoin(rooms, eq(bookings.roomId, rooms.id))
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!row) {
      throw new ApiError(404, 'Booking not found.', 'NOT_FOUND');
    }

    if (row.userId !== req.user!.id && req.user!.role !== 'admin') {
      throw new ApiError(403, 'You do not have permission to view this booking.', 'FORBIDDEN');
    }

    res.json({ booking: row });
  }),
);

export async function cancelBookingWithRefund(params: {
  bookingId: string;
  actorUserId: number;
  actorRole: 'guest' | 'admin';
  stripeClient?: StripeRefundClient | null;
}): Promise<{ booking: typeof bookings.$inferSelect; refund: RefundOutcome | null }> {
  const { cancelled, paymentIntentId, bookingUserId, bookingReference } = await db.transaction(
    async (tx) => {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, params.bookingId))
        .for('update')
        .limit(1);

      if (!booking) throw new ApiError(404, 'Booking not found.', 'NOT_FOUND');
      if (booking.userId !== params.actorUserId && params.actorRole !== 'admin') {
        throw new ApiError(403, 'You do not have permission to cancel this booking.', 'FORBIDDEN');
      }
      if (booking.status !== 'pending' && booking.status !== 'confirmed') {
        throw new ApiError(409, `Cannot cancel a booking with status '${booking.status}'.`, 'INVALID_STATE');
      }

      const [succeededPayment] =
        booking.status === 'confirmed'
          ? await tx
              .select({ stripePaymentIntentId: payments.stripePaymentIntentId })
              .from(payments)
              .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'succeeded')))
              .limit(1)
          : [];

      const [row] = await tx
        .update(bookings)
        .set({
          status: 'cancelled',
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id))
        .returning();

      await tx.insert(notifications).values({
        userId: booking.userId,
        type: 'booking',
        title: 'Reservation Cancelled',
        message: `Your reservation ${booking.reference} has been cancelled.`,
        link: '/trips',
      });

      return {
        cancelled: row,
        paymentIntentId: succeededPayment?.stripePaymentIntentId ?? null,
        bookingUserId: booking.userId,
        bookingReference: booking.reference,
      };
    },
  );

  // Release DB row locks before contacting Stripe for refunds.
  let refund: RefundOutcome | null = null;
  if (paymentIntentId) {
    refund = await issueStripeRefund({
      paymentIntentId,
      bookingId: cancelled.id,
      bookingReference,
      userId: bookingUserId,
      reason: 'requested_by_customer',
      stripeClient: params.stripeClient,
    });
  }

  return { booking: cancelled, refund };
}

router.post(
  '/:id/cancel',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const bookingId = req.params['id'] ?? '';
    if (!isUuid(bookingId)) {
      throw new ApiError(400, 'Booking ID must be a valid UUID.', 'INVALID_UUID');
    }

    const { booking, refund } = await cancelBookingWithRefund({
      bookingId,
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
    });

    res.json({ booking, refund });
  }),
);

export default router;
