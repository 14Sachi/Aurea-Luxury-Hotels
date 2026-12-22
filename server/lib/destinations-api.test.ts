import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

// Only run live HTTP+DB route tests when DATABASE_URL is configured (CI & local Postgres verify).
const hasDatabase = Boolean(process.env['DATABASE_URL']?.trim());

async function withServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const { createApiApp } = await import('../app.ts');
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('GET /api/destinations returns 18 destinations, 6 regions including India, and hotel counts', { skip: !hasDatabase }, async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/destinations`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      data: Array<{ slug: string; region: string; hotelCount: number }>;
      facets: { regions: string[]; countries: string[] };
    };
    assert.equal(body.data.length, 18);
    assert.ok(body.facets.regions.includes('India'));
    assert.equal(body.facets.regions.length, 6);
    assert.ok(body.data.every((d) => d.hotelCount >= 2));

    const indiaRes = await fetch(`${baseUrl}/api/destinations?region=India`);
    assert.equal(indiaRes.status, 200);
    const indiaBody = (await indiaRes.json()) as { data: Array<{ region: string }> };
    assert.equal(indiaBody.data.length, 3);
    assert.ok(indiaBody.data.every((d) => d.region === 'India'));
  });
});

test('GET /api/destinations/:slug returns detail + hotels and validates bad slugs', { skip: !hasDatabase }, async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/destinations/udaipur`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      destination: { slug: string; region: string; country: string; hotelCount: number };
      hotels: Array<{ destinationSlug: string; heroImage: string }>;
    };
    assert.equal(body.destination.slug, 'udaipur');
    assert.equal(body.destination.region, 'India');
    assert.equal(body.destination.country, 'India');
    assert.equal(body.hotels.length, 2);
    assert.ok(body.hotels.every((h) => h.heroImage.endsWith('-1600.webp')));

    const missing = await fetch(`${baseUrl}/api/destinations/no-such-place`);
    assert.equal(missing.status, 404);

    const invalid = await fetch(`${baseUrl}/api/destinations/bad_slug!`);
    assert.equal(invalid.status, 400);
  });
});

test('GET /api/hotels supports region, country, destination slug, and amenity filters', { skip: !hasDatabase }, async () => {
  await withServer(async (baseUrl) => {
    const indiaRes = await fetch(`${baseUrl}/api/hotels?region=India&limit=20`);
    assert.equal(indiaRes.status, 200);
    const indiaBody = (await indiaRes.json()) as {
      data: Array<{ region: string; country: string; destinationSlug: string }>;
      pagination: { total: number };
    };
    assert.equal(indiaBody.pagination.total, 6);
    assert.ok(indiaBody.data.every((h) => h.region === 'India'));

    const italyRes = await fetch(`${baseUrl}/api/hotels?country=Italy&limit=20`);
    assert.equal(italyRes.status, 200);
    const italyBody = (await italyRes.json()) as { pagination: { total: number } };
    assert.equal(italyBody.pagination.total, 4);

    const slugRes = await fetch(`${baseUrl}/api/hotels?destination=lake-como`);
    assert.equal(slugRes.status, 200);
    const slugBody = (await slugRes.json()) as { pagination: { total: number } };
    assert.equal(slugBody.pagination.total, 2);

    const onsenRes = await fetch(`${baseUrl}/api/hotels?amenity=Onsen`);
    assert.equal(onsenRes.status, 200);
    const onsenBody = (await onsenRes.json()) as {
      data: Array<{ amenities: string[] }>;
      pagination: { total: number };
    };
    assert.ok(onsenBody.pagination.total >= 2);
    assert.ok(onsenBody.data.every((h) => h.amenities.some((a) => a.toLowerCase().includes('onsen'))));
  });
});
