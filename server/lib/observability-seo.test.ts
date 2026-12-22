import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolveRequestId } from './logger.ts';
import { buildRobotsTxt, buildSitemapXml, escapeXml } from '../routes/seo.ts';
import { validateEnv } from '../env.ts';

const hasDatabase = Boolean(process.env['DATABASE_URL']?.trim());

test('resolveRequestId accepts safe IDs and replaces invalid headers with UUID', () => {
  assert.equal(resolveRequestId('req_12345678-abcd'), 'req_12345678-abcd');
  const injected = resolveRequestId('bad\r\nheader');
  assert.match(injected, /^[0-9a-f-]{36}$/i);
  const missing = resolveRequestId(undefined);
  assert.match(missing, /^[0-9a-f-]{36}$/i);
});

test('validateEnv parses LOG_LEVEL and validates https SENTRY_DSN', () => {
  const defaults = validateEnv({ NODE_ENV: 'development' });
  assert.equal(defaults.logLevel, 'info');
  assert.equal(defaults.sentryDsn, null);

  const custom = validateEnv({
    NODE_ENV: 'development',
    LOG_LEVEL: 'warn',
    SENTRY_DSN: 'https://public@example.ingest.sentry.io/12345',
  });
  assert.equal(custom.logLevel, 'warn');
  assert.equal(custom.sentryDsn, 'https://public@example.ingest.sentry.io/12345');

  const insecure = validateEnv({
    NODE_ENV: 'development',
    SENTRY_DSN: 'http://insecure.example.com/123',
  });
  assert.equal(insecure.sentryDsn, null);
});

test('buildRobotsTxt and buildSitemapXml escape XML and include canonical URLs', () => {
  const robots = buildRobotsTxt('https://aurea.example.com/');
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Sitemap: https:\/\/aurea\.example\.com\/sitemap\.xml/);

  assert.equal(escapeXml('<a&"b">'), '&lt;a&amp;&quot;b&quot;&gt;');

  const xml = buildSitemapXml({
    siteOrigin: 'https://aurea.example.com',
    destinationSlugs: [{ slug: 'udaipur', updatedAt: new Date('2026-01-15T00:00:00Z') }],
    hotelSlugs: [{ slug: 'pichola-palace-udaipur', updatedAt: null }],
  });
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /https:\/\/aurea\.example\.com\/destinations\/udaipur/);
  assert.match(xml, /<lastmod>2026-01-15<\/lastmod>/);
  assert.match(xml, /https:\/\/aurea\.example\.com\/hotels\/pichola-palace-udaipur/);
});

test('GET /api/ready, /robots.txt, /sitemap.xml, and x-request-id work end-to-end', { skip: !hasDatabase }, async () => {
  const { createApiApp } = await import('../app.ts');
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const readyRes = await fetch(`${baseUrl}/api/ready`, {
      headers: { 'x-request-id': 'trace_p4_verify_01' },
    });
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.headers.get('x-request-id'), 'trace_p4_verify_01');
    const readyBody = (await readyRes.json()) as { status: string; db: string };
    assert.deepEqual(readyBody, { status: 'ready', db: 'ok' });

    const badReqIdRes = await fetch(`${baseUrl}/api/health`, {
      headers: { 'x-request-id': 'x' },
    });
    assert.equal(badReqIdRes.status, 200);
    assert.match(badReqIdRes.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/i);

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') ?? '', /text\/plain/);
    const robotsText = await robotsRes.text();
    assert.match(robotsText, /Sitemap:/);

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get('content-type') ?? '', /application\/xml/);
    const sitemapText = await sitemapRes.text();
    assert.match(sitemapText, /\/destinations\/udaipur/);
    assert.match(sitemapText, /\/hotels\/pichola-palace-udaipur/);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
