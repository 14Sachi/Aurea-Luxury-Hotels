export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'AUREA Luxury Hotel Booking API',
    version: '1.0.0',
    description:
      'Production-hardened REST API for curated luxury hotel discovery, transactional bookings, Stripe PaymentIntent webhooks, verified guest reviews, loyalty ledger, and admin estate management.',
  },
  servers: [{ url: '/', description: 'Current host' }],
  tags: [
    { name: 'Health', description: 'Service availability' },
    { name: 'Auth', description: 'Email/password authentication with short-lived JWT and rotating httpOnly refresh cookie' },
    { name: 'Destinations', description: 'Global regions, countries, coordinates, and destination guides' },
    { name: 'Hotels', description: 'Curated catalog, live room availability, and quotes' },
    { name: 'Bookings', description: 'Transactional reservations with 15-minute hold expiry' },
    { name: 'Payments', description: 'Stripe PaymentIntents and signed webhook confirmation' },
    { name: 'Reviews', description: 'Verified guest reviews for completed stays' },
    { name: 'Account', description: 'Wishlist, notifications, profile, and loyalty ledger' },
    { name: 'Admin', description: 'Protected KPI analytics, paginated bookings, hotel CRUD, and jobs' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'aurea_refresh_token',
      },
    },
    schemas: {
      ApiError: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          code: { type: 'string' },
          fieldErrors: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
        },
        required: ['error', 'code'],
      },
      PriceQuote: {
        type: 'object',
        properties: {
          nights: { type: 'integer' },
          nightlyRateCents: { type: 'integer' },
          subtotalCents: { type: 'integer' },
          promoCode: { type: ['string', 'null'] },
          discountCents: { type: 'integer' },
          taxableAmountCents: { type: 'integer' },
          taxCents: { type: 'integer' },
          serviceFeeCents: { type: 'integer' },
          totalCents: { type: 'integer' },
          estimatedPoints: { type: 'integer' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Check API process liveness',
        responses: { '200': { description: 'OK' } },
      },
    },
    '/api/ready': {
      get: {
        tags: ['Health'],
        summary: 'Check API readiness including live PostgreSQL connectivity',
        responses: {
          '200': { description: 'Ready (database reachable)' },
          '503': { description: 'Not ready (database unavailable)' },
        },
      },
    },
    '/api/auth/signup': {
      post: {
        tags: ['Auth'],
        summary: 'Create a guest account and issue access token + httpOnly refresh cookie',
        responses: { '201': { description: 'Account created' }, '400': { description: 'Validation error' }, '409': { description: 'Email exists' } },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate with email/password (scrypt + timing-safe verify)',
        responses: { '200': { description: 'Authenticated' }, '401': { description: 'Invalid credentials' } },
      },
    },
    '/api/auth/config': {
      get: {
        tags: ['Auth'],
        summary: 'Public auth feature flags (whether opt-in guest demo login is enabled)',
        responses: { '200': { description: '{ demoLoginEnabled: boolean }' } },
      },
    },
    '/api/auth/demo': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in as the non-admin demo guest account when DEMO_LOGIN_ENABLED=true',
        responses: { '200': { description: 'Demo guest session issued' }, '403': { description: 'Demo login disabled' } },
      },
    },
    '/api/auth/session': {
      get: {
        tags: ['Auth'],
        summary: 'Silently restore session from httpOnly refresh cookie',
        responses: { '200': { description: 'Session payload or null user' } },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token cookie and issue new 15m access token (CSRF guarded)',
        security: [{ refreshCookie: [] }],
        responses: { '200': { description: 'Rotated session' }, '401': { description: 'Invalid token' }, '403': { description: 'CSRF failed' } },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke refresh token and clear cookie',
        responses: { '204': { description: 'Logged out' } },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get authenticated user from JWT access token',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Current user' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/api/destinations': {
      get: {
        tags: ['Destinations'],
        summary: 'List curated destinations with region/country facets, coordinates, and hotel counts',
        parameters: [
          { name: 'region', in: 'query', schema: { type: 'string' } },
          { name: 'country', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Destination list and facets' } },
      },
    },
    '/api/destinations/{slug}': {
      get: {
        tags: ['Destinations'],
        summary: 'Get destination guide with coordinates and active hotels',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Destination detail and hotels' }, '404': { description: 'Not found' } },
      },
    },
    '/api/hotels': {
      get: {
        tags: ['Hotels'],
        summary: 'Search and filter sanctuaries with pagination, sorting, and live availability',
        parameters: [
          { name: 'destination', in: 'query', schema: { type: 'string' } },
          { name: 'region', in: 'query', schema: { type: 'string' } },
          { name: 'country', in: 'query', schema: { type: 'string' } },
          { name: 'amenity', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string', enum: ['palace', 'resort', 'boutique', 'villa', 'alpine'] } },
          { name: 'minRating', in: 'query', schema: { type: 'number' } },
          { name: 'maxPrice', in: 'query', schema: { type: 'integer' } },
          { name: 'guests', in: 'query', schema: { type: 'integer' } },
          { name: 'checkIn', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'checkOut', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['rating', 'price_asc', 'price_desc', 'name'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 12 } },
        ],
        responses: { '200': { description: 'Paginated hotel list' } },
      },
    },
    '/api/hotels/{id}': {
      get: {
        tags: ['Hotels'],
        summary: 'Get hotel detail by numeric ID or slug with rooms and verified reviews',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Hotel details' }, '404': { description: 'Not found' } },
      },
    },
    '/api/hotels/{hotelId}/rooms/{roomId}/availability': {
      get: {
        tags: ['Hotels'],
        summary: 'Check live suite availability and receive server-calculated quote',
        parameters: [
          { name: 'hotelId', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'roomId', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'checkIn', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'checkOut', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'guests', in: 'query', schema: { type: 'integer' } },
          { name: 'promoCode', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Availability and quote' }, '400': { description: 'Invalid dates or IDs' } },
      },
    },
    '/api/bookings/quote': {
      post: {
        tags: ['Bookings'],
        summary: 'Compute itemized server-side quote (subtotal, promo, 12% tax, service fee)',
        responses: { '200': { description: 'Server quote' }, '400': { description: 'Validation or promo error' } },
      },
    },
    '/api/bookings': {
      get: {
        tags: ['Bookings'],
        summary: 'List authenticated guest bookings with review eligibility',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Bookings list' }, '401': { description: 'Unauthorized' } },
      },
      post: {
        tags: ['Bookings'],
        summary: 'Create a 15-minute pending reservation hold (FOR UPDATE + daterange overlap check)',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Hold created' }, '409': { description: 'Dates unavailable' } },
      },
    },
    '/api/bookings/{id}': {
      get: {
        tags: ['Bookings'],
        summary: 'Fetch single booking by UUID (owner or admin only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Booking detail' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
    },
    '/api/bookings/{id}/cancel': {
      post: {
        tags: ['Bookings'],
        summary: 'Cancel a pending or confirmed reservation and auto-refund captured Stripe payments',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Cancelled with optional refund outcome' }, '409': { description: 'Invalid status' } },
      },
    },
    '/api/payments/create-intent': {
      post: {
        tags: ['Payments'],
        summary: 'Create Stripe PaymentIntent for exact server-stored booking total',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'PaymentIntent client secret' }, '503': { description: 'Stripe not configured' } },
      },
    },
    '/api/payments/webhook': {
      post: {
        tags: ['Payments'],
        summary: 'Stripe signed webhook endpoint (raw body required). Handles confirmation, 23P01 auto-refund, and charge.refunded.',
        responses: { '200': { description: 'Processed idempotently' }, '400': { description: 'Invalid signature' } },
      },
    },
    '/api/reviews': {
      post: {
        tags: ['Reviews'],
        summary: 'Submit verified review for own completed booking (one per booking)',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Review created' }, '409': { description: 'Already reviewed or not completed' } },
      },
    },
    '/api/wishlist': {
      get: { tags: ['Account'], summary: 'List saved sanctuaries', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Saved list' } } },
      post: { tags: ['Account'], summary: 'Save a sanctuary', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Saved' } } },
    },
    '/api/wishlist/{hotelId}': {
      delete: { tags: ['Account'], summary: 'Remove sanctuary from wishlist', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Removed' } } },
    },
    '/api/notifications': {
      get: { tags: ['Account'], summary: 'List guest notifications and unread count', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Notifications' } } },
    },
    '/api/profile': {
      get: { tags: ['Account'], summary: 'Fetch member profile', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Profile' } } },
      patch: { tags: ['Account'], summary: 'Update member fullName or phone', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated profile' } } },
    },
    '/api/profile/loyalty': {
      get: { tags: ['Account'], summary: 'Get loyalty points balance, tier, and ledger', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Loyalty ledger' } } },
    },
    '/api/admin/stats': {
      get: { tags: ['Admin'], summary: 'Estate KPIs and confirmed revenue by hotel', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Stats' }, '403': { description: 'Admin only' } } },
    },
    '/api/admin/bookings': {
      get: { tags: ['Admin'], summary: 'Paginated, searchable, filterable admin reservations table', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Paginated bookings' } } },
    },
    '/api/admin/hotels': {
      post: { tags: ['Admin'], summary: 'Create hotel sanctuary', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/api/admin/hotels/{id}': {
      patch: { tags: ['Admin'], summary: 'Update hotel sanctuary', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
      delete: { tags: ['Admin'], summary: 'Soft-archive hotel sanctuary', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Archived' } } },
    },
    '/api/admin/bookings/{id}/complete': {
      post: { tags: ['Admin'], summary: 'Mark stay completed and award loyalty points idempotently', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Completed' } } },
    },
    '/api/admin/jobs/run': {
      post: { tags: ['Admin'], summary: 'Run pending hold expiry and stay completion sweep', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Sweep summary' } } },
    },
  },
} as const;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderDocsHtml(): string {
  const grouped = new Map<
    string,
    Array<{ path: string; method: string; summary: string; responses: string; auth: boolean }>
  >();

  for (const [routePath, methods] of Object.entries(openApiSpec.paths)) {
    for (const [method, info] of Object.entries(methods)) {
      const op = info as {
        tags?: readonly string[];
        summary?: string;
        responses?: Record<string, unknown>;
        security?: readonly unknown[];
      };
      const tag = op.tags?.[0] ?? 'General';
      if (!grouped.has(tag)) grouped.set(tag, []);
      grouped.get(tag)!.push({
        path: routePath,
        method,
        summary: op.summary ?? '',
        responses: Object.keys(op.responses ?? {}).join(', '),
        auth: Boolean(op.security?.length),
      });
    }
  }

  const sectionsHtml = Array.from(grouped.entries())
    .map(([tag, ops]) => {
      const cards = ops
        .map(
          (op) => `<article class="op">
  <div class="op-head">
    <span class="method">${escapeHtml(op.method)}</span>
    <span class="path">${escapeHtml(op.path)}</span>
  </div>
  <p class="summary">${escapeHtml(op.summary)}</p>
  <div class="meta">Responses: ${escapeHtml(op.responses)}${op.auth ? ' · Auth required' : ''}</div>
</article>`,
        )
        .join('\n');
      return `<section class="tag-group"><h2>${escapeHtml(tag)}</h2>${cards}</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AUREA API Documentation (OpenAPI 3.1)</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #F8F6F2; color: #1A1815; line-height: 1.5; }
    header { border-bottom: 1px solid rgba(26,24,21,0.12); padding: 24px 32px; background: #F8F6F2; }
    header h1 { margin: 0; font-family: Georgia, serif; font-weight: 400; font-size: 28px; }
    header p { margin: 6px 0 0; color: #5C564D; font-size: 14px; }
    main { max-width: 980px; margin: 0 auto; padding: 32px; }
    .spec-link { display: inline-block; margin-top: 12px; color: #8C6D14; font-size: 13px; text-decoration: underline; }
    .tag-group { margin-top: 32px; }
    .tag-group h2 { font-family: Georgia, serif; font-weight: 400; border-bottom: 1px solid rgba(26,24,21,0.12); padding-bottom: 8px; }
    .op { border: 1px solid rgba(26,24,21,0.12); background: #fff; padding: 14px 16px; margin-bottom: 10px; }
    .op-head { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
    .method { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #8C6D14; text-transform: uppercase; min-width: 58px; }
    .path { font-family: ui-monospace, monospace; font-size: 13px; color: #1A1815; font-weight: 600; }
    .summary { margin: 6px 0 0; font-size: 13px; color: #5C564D; }
    .meta { margin-top: 6px; font-size: 12px; color: #5C564D; }
  </style>
</head>
<body>
  <header>
    <h1>AUREA API Reference</h1>
    <p>OpenAPI 3.1 documentation for the hardened luxury hotel booking platform.</p>
    <a class="spec-link" href="/api/openapi.json">Download raw OpenAPI 3.1 JSON</a>
  </header>
  <main>${sectionsHtml}</main>
</body>
</html>`;
}
