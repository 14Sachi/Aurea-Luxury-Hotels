import { Router } from 'express';
import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { destinations, hotels } from '../../src/db/schema.ts';
import { ApiError, asyncHandler } from '../errors.ts';

const listQuerySchema = z.object({
  region: z.string().trim().max(80).optional(),
  country: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
});

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const conditions: SQL[] = [];

    if (query.region) conditions.push(ilike(destinations.region, query.region));
    if (query.country) conditions.push(ilike(destinations.country, query.country));
    if (query.search) {
      const pattern = `%${query.search}%`;
      conditions.push(
        or(
          ilike(destinations.name, pattern),
          ilike(destinations.country, pattern),
          ilike(destinations.region, pattern),
        )!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, facetRows] = await Promise.all([
      db
        .select({
          id: destinations.id,
          slug: destinations.slug,
          name: destinations.name,
          country: destinations.country,
          region: destinations.region,
          latitude: destinations.latitude,
          longitude: destinations.longitude,
          heroImage: destinations.heroImage,
          description: destinations.description,
          hotelCount: sql<number>`count(${hotels.id}) filter (where ${hotels.active} = true)::int`,
          minPriceCents: sql<number>`coalesce(min(${hotels.minPriceCents}) filter (where ${hotels.active} = true), 0)::int`,
        })
        .from(destinations)
        .leftJoin(hotels, eq(hotels.destinationId, destinations.id))
        .where(whereClause)
        .groupBy(destinations.id)
        .orderBy(asc(destinations.region), asc(destinations.name)),
      db
        .selectDistinct({
          region: destinations.region,
          country: destinations.country,
        })
        .from(destinations)
        .orderBy(asc(destinations.region), asc(destinations.country)),
    ]);

    const regions = Array.from(new Set(facetRows.map((f) => f.region)));
    const countries = Array.from(new Set(facetRows.map((f) => f.country))).sort();

    res.json({
      data: rows,
      facets: {
        regions,
        countries,
      },
    });
  }),
);

router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const slug = (req.params['slug'] ?? '').trim().toLowerCase();
    if (!/^[a-z0-9-]+$/.test(slug)) {
      throw new ApiError(400, 'Invalid destination slug.', 'INVALID_SLUG');
    }

    const [destination] = await db
      .select({
        id: destinations.id,
        slug: destinations.slug,
        name: destinations.name,
        country: destinations.country,
        region: destinations.region,
        latitude: destinations.latitude,
        longitude: destinations.longitude,
        heroImage: destinations.heroImage,
        description: destinations.description,
      })
      .from(destinations)
      .where(eq(destinations.slug, slug))
      .limit(1);

    if (!destination) {
      throw new ApiError(404, 'Destination not found.', 'NOT_FOUND');
    }

    const destinationHotels = await db
      .select({
        id: hotels.id,
        slug: hotels.slug,
        name: hotels.name,
        destinationId: hotels.destinationId,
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
      .where(and(eq(hotels.destinationId, destination.id), eq(hotels.active, true)))
      .orderBy(desc(hotels.rating), asc(hotels.name));

    res.json({
      destination: {
        ...destination,
        hotelCount: destinationHotels.length,
        minPriceCents:
          destinationHotels.length > 0
            ? Math.min(...destinationHotels.map((h) => h.minPriceCents))
            : 0,
      },
      hotels: destinationHotels.map((h) => ({
        ...h,
        destinationSlug: destination.slug,
        region: destination.region,
        latitude: destination.latitude,
        longitude: destination.longitude,
        rating: Number(h.rating),
      })),
    });
  }),
);

export default router;
