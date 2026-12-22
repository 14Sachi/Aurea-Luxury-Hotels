import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { hotels, wishlists } from '../../src/db/schema.ts';
import { ApiError, asyncHandler } from '../errors.ts';
import { parsePositiveInt } from '../lib/bookings.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const addWishlistSchema = z.object({
  hotelId: z.number().int().positive(),
});

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const rows = await db
      .select({
        id: wishlists.id,
        hotelId: hotels.id,
        slug: hotels.slug,
        name: hotels.name,
        destination: hotels.destination,
        country: hotels.country,
        category: hotels.category,
        heroImage: hotels.heroImage,
        rating: hotels.rating,
        reviewCount: hotels.reviewCount,
        minPriceCents: hotels.minPriceCents,
        createdAt: wishlists.createdAt,
      })
      .from(wishlists)
      .innerJoin(hotels, eq(wishlists.hotelId, hotels.id))
      .where(and(eq(wishlists.userId, req.user!.id), eq(hotels.active, true)))
      .orderBy(desc(wishlists.createdAt));

    res.json({ data: rows.map((r) => ({ ...r, rating: Number(r.rating) })) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const { hotelId } = addWishlistSchema.parse(req.body);
    const [hotel] = await db
      .select({ id: hotels.id })
      .from(hotels)
      .where(and(eq(hotels.id, hotelId), eq(hotels.active, true)))
      .limit(1);
    if (!hotel) throw new ApiError(404, 'Hotel not found.', 'NOT_FOUND');

    await db
      .insert(wishlists)
      .values({ userId: req.user!.id, hotelId })
      .onConflictDoNothing();

    res.status(201).json({ hotelId, saved: true });
  }),
);

router.delete(
  '/:hotelId',
  asyncHandler(async (req: AuthRequest, res) => {
    const hotelId = parsePositiveInt(req.params['hotelId'] ?? '');
    if (hotelId === null) {
      throw new ApiError(400, 'Hotel ID must be a positive integer.', 'INVALID_ID');
    }

    await db
      .delete(wishlists)
      .where(and(eq(wishlists.userId, req.user!.id), eq(wishlists.hotelId, hotelId)));

    res.status(204).end();
  }),
);

export default router;
