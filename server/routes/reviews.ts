import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { bookings, notifications, reviews } from '../../src/db/schema.ts';
import { ApiError, asyncHandler } from '../errors.ts';
import { isUuid } from '../lib/bookings.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const createReviewSchema = z.object({
  bookingId: z.string().refine(isUuid, 'bookingId must be a valid UUID.'),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120),
  comment: z.string().trim().min(10, 'Review comment must be at least 10 characters.').max(1500),
});

const router = Router();

router.post(
  '/',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = createReviewSchema.parse(req.body);
    const userId = req.user!.id;

    const [booking] = await db
      .select({
        id: bookings.id,
        userId: bookings.userId,
        hotelId: bookings.hotelId,
        reference: bookings.reference,
        status: bookings.status,
      })
      .from(bookings)
      .where(eq(bookings.id, body.bookingId))
      .limit(1);

    if (!booking) {
      throw new ApiError(404, 'Booking not found.', 'NOT_FOUND');
    }
    if (booking.userId !== userId) {
      throw new ApiError(403, 'You can only review your own stays.', 'FORBIDDEN');
    }
    if (booking.status !== 'completed') {
      throw new ApiError(409, 'Only completed stays can be reviewed.', 'STAY_NOT_COMPLETED');
    }

    const [existing] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(eq(reviews.bookingId, booking.id))
      .limit(1);

    if (existing) {
      throw new ApiError(409, 'You have already submitted a review for this booking.', 'REVIEW_EXISTS');
    }

    const [created] = await db
      .insert(reviews)
      .values({
        bookingId: booking.id,
        userId,
        hotelId: booking.hotelId,
        rating: body.rating,
        title: body.title,
        comment: body.comment,
      })
      .returning();

    await db.insert(notifications).values({
      userId,
      type: 'review',
      title: 'Review Published',
      message: `Thank you for sharing your impressions of stay ${booking.reference}.`,
      link: `/hotels/${booking.hotelId}`,
    });

    res.status(201).json({ review: created });
  }),
);

export default router;
