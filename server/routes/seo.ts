import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { destinations, hotels } from '../../src/db/schema.ts';
import { getEnv } from '../env.ts';

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function getCanonicalOrigin(): string {
  const env = getEnv();
  return env.allowedOrigins[0] ?? 'http://localhost:3000';
}

export function buildRobotsTxt(siteOrigin: string): string {
  const base = siteOrigin.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /destinations',
    'Allow: /hotels',
    'Disallow: /admin',
    'Disallow: /checkout',
    'Disallow: /trips',
    'Disallow: /profile',
    'Disallow: /wishlist',
    'Disallow: /notifications',
    'Disallow: /api/',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(params: {
  siteOrigin: string;
  destinationSlugs: Array<{ slug: string; updatedAt?: Date | null }>;
  hotelSlugs: Array<{ slug: string; updatedAt?: Date | null }>;
}): string {
  const base = params.siteOrigin.replace(/\/+$/, '');

  const entries: Array<{ loc: string; lastmod?: string; changefreq: string; priority: string }> = [
    { loc: `${base}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${base}/destinations`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${base}/hotels`, changefreq: 'daily', priority: '0.9' },
    ...params.destinationSlugs.map((d) => ({
      loc: `${base}/destinations/${encodeURIComponent(d.slug)}`,
      lastmod: d.updatedAt ? d.updatedAt.toISOString().slice(0, 10) : undefined,
      changefreq: 'weekly',
      priority: '0.8',
    })),
    ...params.hotelSlugs.map((h) => ({
      loc: `${base}/hotels/${encodeURIComponent(h.slug)}`,
      lastmod: h.updatedAt ? h.updatedAt.toISOString().slice(0, 10) : undefined,
      changefreq: 'weekly',
      priority: '0.8',
    })),
  ];

  const urlsXml = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmodTag}<changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
}

export function handleRobotsTxt(_req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildRobotsTxt(getCanonicalOrigin()));
}

export async function handleSitemapXml(_req: Request, res: Response): Promise<void> {
  const [destRows, hotelRows] = await Promise.all([
    db.select({ slug: destinations.slug, updatedAt: destinations.updatedAt }).from(destinations),
    db
      .select({ slug: hotels.slug, updatedAt: hotels.updatedAt })
      .from(hotels)
      .where(eq(hotels.active, true)),
  ]);

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(
    buildSitemapXml({
      siteOrigin: getCanonicalOrigin(),
      destinationSlugs: destRows,
      hotelSlugs: hotelRows,
    }),
  );
}
