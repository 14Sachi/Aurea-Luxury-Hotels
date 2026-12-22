import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from './index.ts';
import { destinations, hotels, promoCodes, rooms, users } from './schema.ts';
import { seedCatalogSchema } from './seed-schema.ts';
import { hashPassword } from '../../server/lib/crypto.ts';

const SEED_PROMOS = [
  {
    code: 'AUREA10',
    discountType: 'percent' as const,
    discountValue: 10,
    minSubtotalCents: 50000,
    maxDiscountCents: 50000,
    usageLimit: 500,
  },
  {
    code: 'GOLDEN250',
    discountType: 'fixed_cents' as const,
    discountValue: 25000,
    minSubtotalCents: 150000,
    maxDiscountCents: 25000,
    usageLimit: 250,
  },
];

async function seed(): Promise<void> {
  console.log('Seeding AUREA PostgreSQL database...');

  const dataPath = path.resolve(process.cwd(), 'src/db/seed-data.json');
  const raw = JSON.parse(await fs.readFile(dataPath, 'utf8')) as unknown;
  const catalog = seedCatalogSchema.parse(raw);

  // 1. Upsert destinations first and map slug -> id
  const destinationIds = new Map<string, number>();
  for (const d of catalog.destinations) {
    const [row] = await db
      .insert(destinations)
      .values({
        slug: d.slug,
        name: d.name,
        country: d.country,
        region: d.region,
        latitude: d.latitude,
        longitude: d.longitude,
        heroImage: d.heroImage,
        description: d.description,
      })
      .onConflictDoUpdate({
        target: destinations.slug,
        set: {
          name: d.name,
          country: d.country,
          region: d.region,
          latitude: d.latitude,
          longitude: d.longitude,
          heroImage: d.heroImage,
          description: d.description,
          updatedAt: new Date(),
        },
      })
      .returning({ id: destinations.id, slug: destinations.slug });
    destinationIds.set(row.slug, row.id);
  }

  // 2. Upsert hotels linked to destination_id, then upsert their rooms
  for (const h of catalog.hotels) {
    const destinationId = destinationIds.get(h.destinationSlug);
    if (!destinationId) {
      throw new Error(`Destination ID missing for slug: ${h.destinationSlug}`);
    }
    const minPriceCents = Math.min(...h.rooms.map((r) => r.pricePerNightCents));

    const [hotel] = await db
      .insert(hotels)
      .values({
        slug: h.slug,
        name: h.name,
        destinationId,
        destination: h.destination,
        country: h.country,
        city: h.city,
        address: h.address,
        category: h.category,
        description: h.description,
        heroImage: h.heroImage,
        galleryImages: h.galleryImages,
        amenities: h.amenities,
        seedRating: h.seedRating,
        seedReviewCount: h.seedReviewCount,
        rating: h.seedRating,
        reviewCount: h.seedReviewCount,
        minPriceCents,
        featured: h.featured,
        active: true,
      })
      .onConflictDoUpdate({
        target: hotels.slug,
        set: {
          name: h.name,
          destinationId,
          destination: h.destination,
          country: h.country,
          city: h.city,
          address: h.address,
          category: h.category,
          description: h.description,
          heroImage: h.heroImage,
          galleryImages: h.galleryImages,
          amenities: h.amenities,
          seedRating: h.seedRating,
          seedReviewCount: h.seedReviewCount,
          minPriceCents,
          featured: h.featured,
          active: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    for (const r of h.rooms) {
      await db
        .insert(rooms)
        .values({
          hotelId: hotel.id,
          name: r.name,
          description: r.description,
          roomType: r.roomType,
          maxGuests: r.maxGuests,
          sizeSqm: r.sizeSqm,
          bedConfig: r.bedConfig,
          pricePerNightCents: r.pricePerNightCents,
          amenities: r.amenities,
          imageUrl: r.imageUrl,
          active: true,
        })
        .onConflictDoUpdate({
          target: [rooms.hotelId, rooms.name],
          set: {
            description: r.description,
            roomType: r.roomType,
            maxGuests: r.maxGuests,
            sizeSqm: r.sizeSqm,
            bedConfig: r.bedConfig,
            pricePerNightCents: r.pricePerNightCents,
            amenities: r.amenities,
            imageUrl: r.imageUrl,
            active: true,
          },
        });
    }

    // Recompute baseline + live review ratings idempotently
    await db.execute(sql`SELECT refresh_hotel_rating(${hotel.id})`);
  }

  // 3. Upsert promo codes
  for (const promo of SEED_PROMOS) {
    await db
      .insert(promoCodes)
      .values(promo)
      .onConflictDoUpdate({
        target: promoCodes.code,
        set: {
          discountType: promo.discountType,
          discountValue: promo.discountValue,
          minSubtotalCents: promo.minSubtotalCents,
          maxDiscountCents: promo.maxDiscountCents,
          usageLimit: promo.usageLimit,
          active: true,
        },
      });
  }

  // 4. Optional env-configured password accounts (never hardcode plaintext credentials in code)
  const adminEmail = process.env['SEED_ADMIN_EMAIL']?.trim().toLowerCase();
  const adminPassword = process.env['SEED_ADMIN_PASSWORD'];
  if (adminEmail && adminPassword) {
    const passwordHash = await hashPassword(adminPassword);
    await db
      .insert(users)
      .values({
        email: adminEmail,
        passwordHash,
        fullName: 'AUREA Concierge Admin',
        role: 'admin',
        loyaltyTier: 'platinum',
        loyaltyPoints: 5000,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { passwordHash, role: 'admin', updatedAt: new Date() },
      });
    console.log(`Seeded admin account: ${adminEmail}`);
  } else {
    console.log('Skipped password admin seed (set SEED_ADMIN_EMAIL & SEED_ADMIN_PASSWORD to seed).');
  }

  const guestEmail = process.env['SEED_GUEST_EMAIL']?.trim().toLowerCase();
  const guestPassword = process.env['SEED_GUEST_PASSWORD'];
  if (guestEmail && guestPassword) {
    const passwordHash = await hashPassword(guestPassword);
    await db
      .insert(users)
      .values({
        email: guestEmail,
        passwordHash,
        fullName: 'Elena Laurent',
        role: 'guest',
        loyaltyTier: 'gold',
        loyaltyPoints: 1800,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { passwordHash, updatedAt: new Date() },
      });
    console.log(`Seeded demo guest account: ${guestEmail}`);
  } else {
    console.log('Skipped password guest seed (set SEED_GUEST_EMAIL & SEED_GUEST_PASSWORD to seed).');
  }

  // Verify count summary
  const [destCount] = await db.select({ count: sql<number>`count(*)::int` }).from(destinations);
  const [hotelCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(hotels)
    .where(eq(hotels.active, true));
  const [roomCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(rooms)
    .where(eq(rooms.active, true));
  console.log(
    `Seed complete: ${destCount?.count ?? 0} destinations, ${hotelCount?.count ?? 0} hotels, ${roomCount?.count ?? 0} rooms.`,
  );
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
