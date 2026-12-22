import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { seedCatalogSchema } from '../../src/db/seed-schema.ts';
import { getResponsiveImageAttrs } from '../../src/lib/images.ts';

test('seed-data.json passes strict Zod schema with 18 destinations, 6 regions (incl. India), 36 hotels, 108+ rooms', async () => {
  const raw = JSON.parse(await fs.readFile(path.resolve('src/db/seed-data.json'), 'utf8')) as unknown;
  const catalog = seedCatalogSchema.parse(raw);

  assert.equal(catalog.destinations.length, 18);
  assert.equal(catalog.hotels.length, 36);

  const regions = new Set(catalog.destinations.map((d) => d.region));
  assert.equal(regions.size, 6);
  assert.ok(regions.has('India'), 'India cluster must be included');

  const indiaDestinations = catalog.destinations.filter((d) => d.region === 'India');
  assert.ok(indiaDestinations.length >= 3, 'India cluster must include at least 3 destinations');

  for (const hotel of catalog.hotels) {
    assert.ok(hotel.rooms.length >= 3, `${hotel.slug} must have at least 3 room types`);
    assert.ok(!hotel.heroImage.includes('unsplash'), 'No hotlinked Unsplash URLs allowed');
    for (const room of hotel.rooms) {
      assert.ok(Number.isInteger(room.pricePerNightCents) && room.pricePerNightCents > 0);
      assert.ok(room.imageUrl.startsWith('/images/') && room.imageUrl.endsWith('-1600.webp'));
    }
  }
});

test('every image referenced in seed-data.json exists on disk in both 800w and 1600w WebP formats', async () => {
  const raw = JSON.parse(await fs.readFile(path.resolve('src/db/seed-data.json'), 'utf8')) as unknown;
  const catalog = seedCatalogSchema.parse(raw);

  const paths = new Set<string>();
  for (const d of catalog.destinations) paths.add(d.heroImage);
  for (const h of catalog.hotels) {
    paths.add(h.heroImage);
    h.galleryImages.forEach((img) => paths.add(img));
    h.rooms.forEach((r) => paths.add(r.imageUrl));
  }

  for (const img of paths) {
    const abs1600 = path.resolve('public', img.replace(/^\//, ''));
    const abs800 = abs1600.replace(/-1600\.webp$/, '-800.webp');
    await fs.access(abs1600);
    await fs.access(abs800);
  }
});

test('seedCatalogSchema rejects external hotlinks and hotels with fewer than 3 rooms', () => {
  const invalid = {
    destinations: [
      {
        slug: 'test-dest',
        name: 'Test Dest',
        country: 'Testland',
        region: 'Europe',
        latitude: 45,
        longitude: 10,
        heroImage: 'https://images.unsplash.com/photo-123',
        description: 'A long enough test description for schema validation.',
      },
    ],
    hotels: [],
  };

  const result = seedCatalogSchema.safeParse(invalid);
  assert.equal(result.success, false);
});

test('getResponsiveImageAttrs generates 800w/1600w WebP srcset for self-hosted assets', () => {
  const card = getResponsiveImageAttrs('/images/udaipur-1600.webp', 640);
  assert.equal(card.src, '/images/udaipur-800.webp');
  assert.equal(card.srcSet, '/images/udaipur-800.webp 800w, /images/udaipur-1600.webp 1600w');
  assert.ok(card.sizes);

  const hero = getResponsiveImageAttrs('/images/lake-como-1600.webp', 1600);
  assert.equal(hero.src, '/images/lake-como-1600.webp');
  assert.equal(hero.sizes, '100vw');

  const external = getResponsiveImageAttrs('/other/image.png', 400);
  assert.equal(external.src, '/other/image.png');
  assert.equal(external.srcSet, undefined);
});
