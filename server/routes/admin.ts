import { Router } from 'express';
import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { bookings, destinations, hotels, rooms, users } from '../../src/db/schema.ts';
import { ApiError, asyncHandler } from '../errors.ts';
import { isUuid, parsePositiveInt } from '../lib/bookings.ts';
import {
  awardLoyaltyPointsForBooking,
  completeFinishedBookings,
  expireStalePendingBookings,
} from '../lib/jobs.ts';
import { requireAdmin, requireAuth } from '../middleware/auth.ts';

const safeUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((u) => {
    if (u.startsWith('/images/') && !u.includes('..')) return true;
    try {
      const parsed = new URL(u);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'URL must be an http(s) address or a /images/ path.');

const hotelInputSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/).min(3).max(120),
  name: z.string().trim().min(2).max(140),
  destinationId: z.number().int().positive().optional(),
  destination: z.string().trim().min(2).max(100),
  country: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  address: z.string().trim().min(4).max(200),
  category: z.enum(['palace', 'resort', 'boutique', 'villa', 'alpine']),
  description: z.string().trim().min(10).max(2000),
  heroImage: safeUrlSchema,
  galleryImages: z.array(safeUrlSchema).max(12).default([]),
  amenities: z.array(z.string().trim().min(1).max(60)).max(24).default([]),
  minPriceCents: z.number().int().positive().default(50000),
  featured: z.boolean().default(false),
});

const roomInputSchema = z.object({
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().min(10).max(1500),
  roomType: z.string().trim().min(2).max(80),
  maxGuests: z.number().int().min(1).max(20),
  sizeSqm: z.number().int().min(10).max(1500),
  bedConfig: z.string().trim().min(2).max(100),
  pricePerNightCents: z.number().int().positive(),
  amenities: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  imageUrl: safeUrlSchema,
});

const bookingsQuerySchema = z.object({
  status: z.enum(['pending', 'confirmed', 'completed', 'cancelled', 'expired']).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['newest', 'check_in', 'total_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const router = Router();
router.use(requireAuth, requireAdmin);

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const [totals] = await db
      .select({
        totalBookings: sql<number>`count(*)::int`,
        confirmedRevenueCents: sql<number>`coalesce(sum(case when status in ('confirmed', 'completed') then total_cents else 0 end), 0)::int`,
        activeStays: sql<number>`count(*) filter (where status = 'confirmed')::int`,
        completedStays: sql<number>`count(*) filter (where status = 'completed')::int`,
        pendingHolds: sql<number>`count(*) filter (where status = 'pending' and expires_at > now())::int`,
      })
      .from(bookings);

    const [hotelStats] = await db
      .select({
        totalHotels: sql<number>`count(*)::int`,
        avgRating: sql<number>`coalesce(round(avg(rating::numeric), 2), 0)::float`,
      })
      .from(hotels)
      .where(eq(hotels.active, true));

    const [guestStats] = await db
      .select({ totalUsers: sql<number>`count(*)::int` })
      .from(users);

    const revenueByHotel = await db
      .select({
        hotelId: hotels.id,
        hotelName: hotels.name,
        revenueCents: sql<number>`coalesce(sum(case when ${bookings.status} in ('confirmed', 'completed') then ${bookings.totalCents} else 0 end), 0)::int`,
        bookingsCount: sql<number>`count(${bookings.id}) filter (where ${bookings.status} in ('confirmed', 'completed'))::int`,
      })
      .from(hotels)
      .leftJoin(bookings, eq(bookings.hotelId, hotels.id))
      .where(eq(hotels.active, true))
      .groupBy(hotels.id, hotels.name)
      .orderBy(desc(sql`coalesce(sum(case when ${bookings.status} in ('confirmed', 'completed') then ${bookings.totalCents} else 0 end), 0)`));

    res.json({
      kpis: {
        totalBookings: totals?.totalBookings ?? 0,
        confirmedRevenueCents: totals?.confirmedRevenueCents ?? 0,
        activeStays: totals?.activeStays ?? 0,
        completedStays: totals?.completedStays ?? 0,
        pendingHolds: totals?.pendingHolds ?? 0,
        totalHotels: hotelStats?.totalHotels ?? 0,
        avgRating: hotelStats?.avgRating ?? 0,
        totalUsers: guestStats?.totalUsers ?? 0,
      },
      revenueByHotel,
    });
  }),
);

router.get(
  '/bookings',
  asyncHandler(async (req, res) => {
    const query = bookingsQuerySchema.parse(req.query);
    const conditions: SQL[] = [];

    if (query.status) conditions.push(eq(bookings.status, query.status));
    if (query.search) {
      const pattern = `%${query.search}%`;
      conditions.push(
        or(
          ilike(bookings.reference, pattern),
          ilike(users.email, pattern),
          ilike(users.fullName, pattern),
          ilike(hotels.name, pattern),
        )!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const orderBy =
      query.sort === 'check_in'
        ? asc(bookings.checkIn)
        : query.sort === 'total_desc'
          ? desc(bookings.totalCents)
          : desc(bookings.createdAt);
    const offset = (query.page - 1) * query.limit;

    const [rows, countRows] = await Promise.all([
      db
        .select({
          id: bookings.id,
          reference: bookings.reference,
          status: bookings.status,
          checkIn: bookings.checkIn,
          checkOut: bookings.checkOut,
          guests: bookings.guests,
          totalCents: bookings.totalCents,
          currency: bookings.currency,
          createdAt: bookings.createdAt,
          hotelName: hotels.name,
          roomName: rooms.name,
          guestName: users.fullName,
          guestEmail: users.email,
        })
        .from(bookings)
        .innerJoin(hotels, eq(bookings.hotelId, hotels.id))
        .innerJoin(rooms, eq(bookings.roomId, rooms.id))
        .innerJoin(users, eq(bookings.userId, users.id))
        .where(whereClause)
        .orderBy(orderBy)
        .limit(query.limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(bookings)
        .innerJoin(hotels, eq(bookings.hotelId, hotels.id))
        .innerJoin(users, eq(bookings.userId, users.id))
        .where(whereClause),
    ]);

    const total = countRows[0]?.total ?? 0;
    res.json({
      data: rows,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  }),
);

router.post(
  '/hotels',
  asyncHandler(async (req, res) => {
    const body = hotelInputSchema.parse(req.body);
    let destinationId = body.destinationId ?? null;
    if (destinationId !== null) {
      const [dest] = await db
        .select({ id: destinations.id })
        .from(destinations)
        .where(eq(destinations.id, destinationId))
        .limit(1);
      if (!dest) throw new ApiError(400, 'Referenced destination does not exist.', 'INVALID_DESTINATION');
    } else {
      const [matched] = await db
        .select({ id: destinations.id })
        .from(destinations)
        .where(
          or(
            ilike(destinations.name, body.destination),
            ilike(destinations.slug, body.destination),
          )!,
        )
        .limit(1);
      if (matched) destinationId = matched.id;
    }

    const [created] = await db
      .insert(hotels)
      .values({ ...body, destinationId })
      .returning();
    res.status(201).json({ hotel: created });
  }),
);

router.patch(
  '/hotels/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params['id'] ?? '');
    if (id === null) throw new ApiError(400, 'Hotel ID must be a positive integer.', 'INVALID_ID');

    const body = hotelInputSchema.partial().parse(req.body);
    const [updated] = await db
      .update(hotels)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(hotels.id, id))
      .returning();

    if (!updated) throw new ApiError(404, 'Hotel not found.', 'NOT_FOUND');
    res.json({ hotel: updated });
  }),
);

router.delete(
  '/hotels/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params['id'] ?? '');
    if (id === null) throw new ApiError(400, 'Hotel ID must be a positive integer.', 'INVALID_ID');

    const [updated] = await db
      .update(hotels)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(hotels.id, id))
      .returning({ id: hotels.id });

    if (!updated) throw new ApiError(404, 'Hotel not found.', 'NOT_FOUND');
    res.status(204).end();
  }),
);

router.post(
  '/hotels/:hotelId/rooms',
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params['hotelId'] ?? '');
    if (hotelId === null) throw new ApiError(400, 'Hotel ID must be a positive integer.', 'INVALID_ID');

    const body = roomInputSchema.parse(req.body);
    const [hotel] = await db.select({ id: hotels.id }).from(hotels).where(eq(hotels.id, hotelId)).limit(1);
    if (!hotel) throw new ApiError(404, 'Hotel not found.', 'NOT_FOUND');

    const [created] = await db.insert(rooms).values({ ...body, hotelId }).returning();
    res.status(201).json({ room: created });
  }),
);

router.post(
  '/bookings/:id/complete',
  asyncHandler(async (req, res) => {
    const bookingId = req.params['id'] ?? '';
    if (!isUuid(bookingId)) throw new ApiError(400, 'Booking ID must be a valid UUID.', 'INVALID_UUID');

    const [existing] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!existing) throw new ApiError(404, 'Booking not found.', 'NOT_FOUND');
    if (existing.status !== 'confirmed') {
      throw new ApiError(409, 'Only confirmed bookings can be marked completed.', 'INVALID_STATE');
    }

    await db
      .update(bookings)
      .set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() })
      .where(eq(bookings.id, bookingId));

    const pointsAwarded = await awardLoyaltyPointsForBooking(bookingId);
    res.json({ bookingId, status: 'completed', pointsAwarded });
  }),
);

router.post(
  '/jobs/run',
  asyncHandler(async (_req, res) => {
    const [expiredCount, completedResult] = await Promise.all([
      expireStalePendingBookings(),
      completeFinishedBookings(),
    ]);
    res.json({
      expiredBookings: expiredCount,
      completedBookings: completedResult.completed,
      pointsAwarded: completedResult.pointsAwarded,
    });
  }),
);

export default router;
