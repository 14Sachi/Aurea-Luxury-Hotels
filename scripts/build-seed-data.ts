import fs from 'node:fs/promises';
import path from 'node:path';
import { seedCatalogSchema, type SeedCatalog, type SeedDestination, type SeedHotel } from '../src/db/seed-schema.ts';

interface RawSourceDestination {
  slug: string;
  name: string;
  country: string;
  region: SeedDestination['region'];
  latitude: number;
  longitude: number;
  imageSlug: string;
  description: string;
}

interface RawSourceRoom {
  name: string;
  roomType: string;
  maxGuests: number;
  sizeSqm: number;
  bedConfig: string;
  nightlyUsd: number;
  amenities: string[];
  description: string;
  imageSlug?: string;
}

interface RawSourceHotel {
  slug: string;
  name: string;
  destinationSlug: string;
  city: string;
  address: string;
  category: SeedHotel['category'];
  description: string;
  imageSlug?: string;
  gallerySlugs: string[];
  amenities: string[];
  rating: number;
  reviewCount: number;
  featured: boolean;
  rooms: RawSourceRoom[];
}

interface RawSourceCatalog {
  destinations: RawSourceDestination[];
  hotels: RawSourceHotel[];
}

function parseInputArg(argv: string[]): string {
  const idx = argv.indexOf('--input');
  if (idx !== -1 && argv[idx + 1]) {
    return argv[idx + 1];
  }
  return 'scripts/source-hotels.json';
}

function toWebpPath(imageSlug: string): string {
  const cleaned = imageSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return `/images/${cleaned}-1600.webp`;
}

export async function buildSeedCatalog(raw: RawSourceCatalog): Promise<SeedCatalog> {
  const destBySlug = new Map<string, RawSourceDestination>();
  for (const d of raw.destinations) {
    destBySlug.set(d.slug, d);
  }

  const destinations: SeedDestination[] = raw.destinations.map((d) => ({
    slug: d.slug.trim().toLowerCase(),
    name: d.name.trim(),
    country: d.country.trim(),
    region: d.region,
    latitude: d.latitude,
    longitude: d.longitude,
    heroImage: toWebpPath(d.imageSlug),
    description: d.description.trim(),
  }));

  const hotels: SeedHotel[] = raw.hotels.map((h) => {
    const dest = destBySlug.get(h.destinationSlug);
    if (!dest) {
      throw new Error(`Hotel "${h.slug}" references unknown destination "${h.destinationSlug}"`);
    }
    const heroSlug = h.imageSlug ?? dest.imageSlug;
    return {
      slug: h.slug.trim().toLowerCase(),
      name: h.name.trim(),
      destinationSlug: dest.slug,
      destination: dest.name,
      country: dest.country,
      city: h.city.trim(),
      address: h.address.trim(),
      category: h.category,
      description: h.description.trim(),
      heroImage: toWebpPath(heroSlug),
      galleryImages: h.gallerySlugs.map(toWebpPath),
      amenities: h.amenities.map((a) => a.trim()),
      seedRating: h.rating.toFixed(2),
      seedReviewCount: h.reviewCount,
      featured: h.featured,
      rooms: h.rooms.map((r, roomIdx) => {
        const roomImageSlug = r.imageSlug ?? h.gallerySlugs[roomIdx % h.gallerySlugs.length] ?? heroSlug;
        return {
          name: r.name.trim(),
          description: r.description.trim(),
          roomType: r.roomType.trim(),
          maxGuests: r.maxGuests,
          sizeSqm: r.sizeSqm,
          bedConfig: r.bedConfig.trim(),
          pricePerNightCents: Math.round(r.nightlyUsd * 100),
          amenities: r.amenities.map((a) => a.trim()),
          imageUrl: toWebpPath(roomImageSlug),
        };
      }),
    };
  });

  const validated = seedCatalogSchema.parse({ destinations, hotels });

  // Verify every referenced WebP image (both 800w and 1600w) exists in public/images
  const referenced = new Set<string>();
  for (const d of validated.destinations) referenced.add(d.heroImage);
  for (const h of validated.hotels) {
    referenced.add(h.heroImage);
    h.galleryImages.forEach((g) => referenced.add(g));
    h.rooms.forEach((r) => referenced.add(r.imageUrl));
  }

  for (const webp1600 of referenced) {
    const abs1600 = path.resolve('public', webp1600.replace(/^\//, ''));
    const abs800 = abs1600.replace(/-1600\.webp$/, '-800.webp');
    await fs.access(abs1600).catch(() => {
      throw new Error(`Missing 1600w asset: ${abs1600}`);
    });
    await fs.access(abs800).catch(() => {
      throw new Error(`Missing 800w asset: ${abs800}`);
    });
  }

  return validated;
}

async function main(): Promise<void> {
  const inputPath = path.resolve(parseInputArg(process.argv.slice(2)));
  const outputPath = path.resolve('src/db/seed-data.json');

  const rawText = await fs.readFile(inputPath, 'utf8');
  const raw = JSON.parse(rawText) as RawSourceCatalog;
  const catalog = await buildSeedCatalog(raw);

  await fs.writeFile(outputPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

  const totalRooms = catalog.hotels.reduce((sum, h) => sum + h.rooms.length, 0);
  const regions = new Set(catalog.destinations.map((d) => d.region));
  console.log(
    `Built src/db/seed-data.json: ${catalog.destinations.length} destinations, ${regions.size} regions, ${catalog.hotels.length} hotels, ${totalRooms} rooms.`,
  );
}

main().catch((err) => {
  console.error('Seed data build failed:', err);
  process.exitCode = 1;
});
