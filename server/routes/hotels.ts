import { Router } from 'express';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { bookings, destinations, hotels, promoCodes, reviews, rooms, users } from '../../src/db/schema.ts';
import { ApiError, asyncHandler } from '../errors.ts';
import { parsePositiveInt, validateBookingDates } from '../lib/bookings.ts';
import { calculatePriceBreakdown } from '../lib/pricing.ts';

const listQuerySchema = z.object({
  destination: z.string().trim().max(120).optional(),
  region: z.string().trim().max(80).optional(),
  country: z.string().trim().max(80).optional(),
  amenity: z.string().trim().max(80).optional(),
  category: z.enum(['palace', 'resort', 'boutique', 'villa', 'alpine']).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  guests: z.coerce.number().int().min(1).max(20).optional(),
  featured: z.enum(['true', 'false']).optional(),
  checkIn: z.string().trim().optional(),
  checkOut: z.string().trim().optional(),
  sort: z.enum(['rating', 'price_asc', 'price_desc', 'name']).default('rating'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const availabilityQuerySchema = z.object({
  checkIn: z.string().trim(),
  checkOut: z.string().trim(),
  guests: z.coerce.number().int().min(1).max(20).default(2),
  promoCode: z.string().trim().max(40).optional(),
});

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const conditions: SQL[] = [eq(hotels.active, true)];

    if (query.destination) {
      const pattern = `%${query.destination}%`;
      conditions.push(
        or(
          ilike(destinations.slug, query.destination),
          ilike(hotels.destination, pattern),
          ilike(hotels.city, pattern),
          ilike(hotels.country, pattern),
          ilike(hotels.name, pattern),
        )!,
      );
    }

    if (query.region) conditions.push(ilike(destinations.region, query.region));
    if (query.country) conditions.push(ilike(hotels.country, query.country));
    if (query.amenity) {
      const amenityPattern = `%${query.amenity}%`;
      conditions.push(
        sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${hotels.amenities}) AS a WHERE a ILIKE ${amenityPattern})`,
      );
    }

    if (query.category) conditions.push(eq(hotels.category, query.category));
    if (query.featured === 'true') conditions.push(eq(hotels.featured, true));
    if (query.minRating !== undefined) {
      conditions.push(sql`${hotels.rating}::numeric >= ${query.minRating}`);
    }
    if (query.minPrice !== undefined) {
      conditions.push(gte(hotels.minPriceCents, query.minPrice * 100));
    }
    if (query.maxPrice !== undefined) {
      conditions.push(lte(hotels.minPriceCents, query.maxPrice * 100));
    }

    // Optional live date/guest availability filter
    if (query.checkIn && query.checkOut) {
      const dateCheck = validateBookingDates(query.checkIn, query.checkOut);
      if (!dateCheck.ok) throw new ApiError(400, dateCheck.message, 'INVALID_DATES');
      const guests = query.guests ?? 1;

      const availableRows = await db
        .selectDistinct({ hotelId: rooms.hotelId })
        .from(rooms)
        .where(
          and(
            eq(rooms.active, true),
            gte(rooms.maxGuests, guests),
            sql`NOT EXISTS (
              SELECT 1 FROM ${bookings} b
               WHERE b.room_id = ${rooms.id}
                 AND (b.status IN ('confirmed', 'completed') OR (b.status = 'pending' AND b.expires_at > NOW()))
                 AND daterange(b.check_in, b.check_out, '[)') && daterange(${query.checkIn}::date, ${query.checkOut}::date, '[)')
            )`,
          ),
        );
      const ids = availableRows.map((r) => r.hotelId);
      if (ids.length === 0) {
        res.json({
          data: [],
          pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
        });
        return;
      }
      conditions.push(inArray(hotels.id, ids));
    } else if (query.guests !== undefined) {
      const matchingHotels = await db
        .selectDistinct({ hotelId: rooms.hotelId })
        .from(rooms)
        .where(and(eq(rooms.active, true), gte(rooms.maxGuests, query.guests)));
      const ids = matchingHotels.map((r) => r.hotelId);
      if (ids.length === 0) {
        res.json({
          data: [],
          pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
        });
        return;
      }
      conditions.push(inArray(hotels.id, ids));
    }

    const whereClause = and(...conditions);
    const orderBy =
      query.sort === 'price_asc'
        ? asc(hotels.minPriceCents)
        : query.sort === 'price_desc'
          ? desc(hotels.minPriceCents)
          : query.sort === 'name'
            ? asc(hotels.name)
            : desc(hotels.rating);

    const offset = (query.page - 1) * query.limit;

    const [rows, countRows] = await Promise.all([
      db
        .select({
          id: hotels.id,
          slug: hotels.slug,
          name: hotels.name,
          destinationId: hotels.destinationId,
          destinationSlug: destinations.slug,
          region: destinations.region,
          latitude: destinations.latitude,
          longitude: destinations.longitude,
          destination: hotels.destination,
          country: hotels.country,
          city: hotels.city,
          category: hotels.category,
          description: hotels.description,
          heroImage: hotels.heroImage,
          amenities: hotels.amenities,
          rating: hotels.rating,
          reviewCount: hotels.reviewCount,
          minPriceCents: hotels.minPriceCents,
          featured: hotels.featured,
        })
        .from(hotels)
        .leftJoin(destinations, eq(hotels.destinationId, destinations.id))
        .where(whereClause)
        .orderBy(orderBy, asc(hotels.id))
        .limit(query.limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(hotels)
        .leftJoin(destinations, eq(hotels.destinationId, destinations.id))
        .where(whereClause),
    ]);

    const total = countRows[0]?.total ?? 0;
    res.json({
      data: rows.map((h) => ({ ...h, rating: Number(h.rating) })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const rawId = req.params['id'] ?? '';
    const numericId = parsePositiveInt(rawId);

    const [hotelRow] = await db
      .select({
        hotel: hotels,
        destinationSlug: destinations.slug,
        region: destinations.region,
        latitude: destinations.latitude,
        longitude: destinations.longitude,
      })
      .from(hotels)
      .leftJoin(destinations, eq(hotels.destinationId, destinations.id))
      .where(
        and(
          eq(hotels.active, true),
          numericId !== null ? eq(hotels.id, numericId) : eq(hotels.slug, rawId),
        ),
      )
      .limit(1);

    if (!hotelRow) {
      throw new ApiError(404, 'Hotel not found.', 'NOT_FOUND');
    }

    const hotel = hotelRow.hotel;

    const [hotelRooms, hotelReviews] = await Promise.all([
      db
        .select()
        .from(rooms)
        .where(and(eq(rooms.hotelId, hotel.id), eq(rooms.active, true)))
        .orderBy(asc(rooms.pricePerNightCents)),
      db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          title: reviews.title,
          comment: reviews.comment,
          createdAt: reviews.createdAt,
          authorName: users.fullName,
        })
        .from(reviews)
        .innerJoin(users, eq(reviews.userId, users.id))
        .where(eq(reviews.hotelId, hotel.id))
        .orderBy(desc(reviews.createdAt))
        .limit(20),
    ]);

    res.json({
      hotel: {
        ...hotel,
        destinationSlug: hotelRow.destinationSlug,
        region: hotelRow.region,
        latitude: hotelRow.latitude,
        longitude: hotelRow.longitude,
        rating: Number(hotel.rating),
        seedRating: Number(hotel.seedRating),
      },
      rooms: hotelRooms,
      reviews: hotelReviews,
    });
  }),
);

router.get(
  '/:hotelId/rooms/:roomId/availability',
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params['hotelId'] ?? '');
    const roomId = parsePositiveInt(req.params['roomId'] ?? '');
    if (hotelId === null || roomId === null) {
      throw new ApiError(400, 'Hotel ID and Room ID must be positive integers.', 'INVALID_ID');
    }

    const query = availabilityQuerySchema.parse(req.query);
    const dateCheck = validateBookingDates(query.checkIn, query.checkOut);
    if (!dateCheck.ok) {
      throw new ApiError(400, dateCheck.message, 'INVALID_DATES');
    }

    const [room] = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.id, roomId), eq(rooms.hotelId, hotelId), eq(rooms.active, true)))
      .limit(1);

    if (!room) {
      throw new ApiError(404, 'Room not found.', 'NOT_FOUND');
    }

    if (query.guests > room.maxGuests) {
      res.json({
        available: false,
        reason: `This room accommodates up to ${room.maxGuests} guests.`,
        room,
        quote: null,
      });
      return;
    }

    const conflicts = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.roomId, room.id),
          sql`(status IN ('confirmed', 'completed') OR (status = 'pending' AND expires_at > NOW()))`,
          sql`daterange(check_in, check_out, '[)') && daterange(${query.checkIn}::date, ${query.checkOut}::date, '[)')`,
        ),
      )
      .limit(1);

    let promoRule = null;
    if (query.promoCode) {
      const code = query.promoCode.toUpperCase();
      const [found] = await db
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.code, code))
        .limit(1);
      if (found) promoRule = found;
    }

    const priceResult = calculatePriceBreakdown(room.pricePerNightCents, dateCheck.nights, promoRule);

    res.json({
      available: conflicts.length === 0,
      reason: conflicts.length === 0 ? null : 'Selected dates are already reserved.',
      room,
      quote: priceResult.ok ? priceResult.value : null,
      promoError: query.promoCode && (!promoRule || !priceResult.ok)
        ? !promoRule
          ? 'Promo code was not found.'
          : !priceResult.ok
            ? priceResult.error.message
            : null
        : null,
    });
  }),
);

export default router;
