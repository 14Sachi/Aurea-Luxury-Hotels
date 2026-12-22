import { z } from 'zod';

export const REGIONS = [
  'Europe',
  'India',
  'Asia',
  'Indian Ocean',
  'Africa',
  'Americas',
] as const;

export const localWebpSchema = z
  .string()
  .regex(/^\/images\/[a-z0-9-]+-1600\.webp$/, 'Image must be a self-hosted /images/<slug>-1600.webp path');

export const seedDestinationSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/).min(2).max(80),
  name: z.string().min(2).max(100),
  country: z.string().min(2).max(80),
  region: z.enum(REGIONS),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  heroImage: localWebpSchema,
  description: z.string().min(20).max(600),
});

export const seedRoomSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().min(10).max(500),
  roomType: z.string().min(2).max(60),
  maxGuests: z.number().int().min(1).max(16),
  sizeSqm: z.number().int().min(15).max(1200),
  bedConfig: z.string().min(2).max(80),
  pricePerNightCents: z.number().int().positive().max(10_000_000),
  amenities: z.array(z.string().min(1).max(60)).min(2).max(12),
  imageUrl: localWebpSchema,
});

export const seedHotelSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/).min(3).max(120),
  name: z.string().min(2).max(120),
  destinationSlug: z.string().regex(/^[a-z0-9-]+$/).min(2).max(80),
  destination: z.string().min(2).max(100),
  country: z.string().min(2).max(80),
  city: z.string().min(2).max(80),
  address: z.string().min(4).max(200),
  category: z.enum(['palace', 'resort', 'boutique', 'villa', 'alpine']),
  description: z.string().min(20).max(1000),
  heroImage: localWebpSchema,
  galleryImages: z.array(localWebpSchema).min(1).max(8),
  amenities: z.array(z.string().min(1).max(60)).min(3).max(16),
  seedRating: z.string().regex(/^[0-5]\.\d{2}$/),
  seedReviewCount: z.number().int().positive(),
  featured: z.boolean(),
  rooms: z.array(seedRoomSchema).min(3),
});

export const seedCatalogSchema = z
  .object({
    destinations: z.array(seedDestinationSchema).min(18),
    hotels: z.array(seedHotelSchema).min(36),
  })
  .superRefine((data, ctx) => {
    const destSlugs = new Set<string>();
    for (const dest of data.destinations) {
      if (destSlugs.has(dest.slug)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate destination slug: ${dest.slug}`,
        });
      }
      destSlugs.add(dest.slug);
    }

    const hotelSlugs = new Set<string>();
    for (const hotel of data.hotels) {
      if (hotelSlugs.has(hotel.slug)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate hotel slug: ${hotel.slug}`,
        });
      }
      hotelSlugs.add(hotel.slug);
      if (!destSlugs.has(hotel.destinationSlug)) {
        ctx.addIssue({
          code: 'custom',
          message: `Hotel ${hotel.slug} references unknown destination ${hotel.destinationSlug}`,
        });
      }
    }
  });

export type SeedDestination = z.infer<typeof seedDestinationSchema>;
export type SeedRoom = z.infer<typeof seedRoomSchema>;
export type SeedHotel = z.infer<typeof seedHotelSchema>;
export type SeedCatalog = z.infer<typeof seedCatalogSchema>;
