# Architecture & Design Decisions

## 1. PostgreSQL & Drizzle ORM
AUREA uses PostgreSQL 16 paired with Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `pg`) configured via a single `DATABASE_URL` environment variable. Non-local TCP hosts automatically enforce TLS with certificate verification (`{ rejectUnauthorized: true }`, never `rejectUnauthorized: false`); local hosts (`localhost`, `127.0.0.1`, `db`, `postgres`, and Unix sockets) disable SSL.

Schema migrations live in `./drizzle` (generated via `npm run db:generate`). `npm run db:migrate` applies Drizzle migrations first and then runs `database/migrations/0001_constraints_and_triggers.sql` idempotently to install `btree_gist`, domain `CHECK` constraints, the `bookings_no_overlap` exclusion guard, the weighted hotel rating trigger, and the unique loyalty-ledger award index.

## 2. Startup Environment Validation & Security Headers
- `server/env.ts` validates required configuration (`DATABASE_URL`, `JWT_SECRET`, `FRONTEND_ORIGIN`) in `production` or when `STRICT_ENV=true`, rejecting wildcard `*` CORS origins.
- Helmet runs with strict Content Security Policy (allowing only `'self'`, Stripe Elements, OpenStreetMap tile images `https://*.tile.openstreetmap.org`, and self-hosted fonts) and `frameguard: { action: 'deny' }`.
- In deployment, Nginx (`deploy/nginx.conf`) and Vercel rewrites (`vercel.json`) serve the web app and `/api/*` from the same origin.

## 3. Authentication & Session Rotation
- Email/password authentication (`/api/auth/signup`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/session`, `/api/auth/me`) uses Node `crypto.scrypt` with per-user salt and `timingSafeEqual` verification.
- Access tokens are short-lived HS256 JWTs (`15m` default) kept solely in memory on the client.
- Refresh tokens are cryptographically random opaque tokens hashed with SHA-256 in PostgreSQL and stored in an `HttpOnly; SameSite=Lax` cookie (`Secure` in production) with rotation on every refresh and CSRF origin/header verification on mutating cookie routes.
- Roles (`guest` / `admin`) are strictly server-controlled. Admin accounts are provisioned solely through `ADMIN_EMAILS` or the seed script (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`).

## 4. Double-Layer Booking Overlap Safety & 15-Minute Pending Expiry
- Because PostgreSQL exclusion constraint predicates must be immutable, `bookings_no_overlap` guards all `confirmed` and `completed` stays against overlapping `daterange(check_in, check_out, '[)')` ranges on the same `room_id`.
- Inside `POST /api/bookings`, the server additionally locks the target room row with `SELECT ... FOR UPDATE` and checks overlaps against both `confirmed`/`completed` stays and unexpired holds (`status = 'pending' AND expires_at > NOW()`).
- Pending holds expire after 15 minutes; a periodic sweeper and `POST /api/admin/jobs/run` mark expired pending bookings as `expired`, complete finished stays past `check_out`, and award loyalty points idempotently in `loyalty_ledger`.

## 5. Stripe PaymentIntent & Signed Webhook Enforcement
Bookings are created with status `pending` and server-computed pricing (room rate × nights − promo + 12% tax + service fee). `POST /api/payments/create-intent` creates a Stripe PaymentIntent for the exact server-stored `total_cents`. Only `POST /api/payments/webhook` — using raw body signature verification (`stripe.webhooks.constructEvent`) and idempotent `webhook_events` tracking — can transition a booking to `confirmed`. When Stripe keys are absent, payment intent creation returns HTTP `503` rather than faking payment success.

## 6. Review Rating Aggregation Trigger
`hotels` stores `seed_rating` and `seed_review_count` separately from live `rating` and `review_count`. The PostgreSQL trigger `refresh_hotel_rating()` combines the baseline seed counts with live `reviews` rows using weighted averaging so submitting a single verified review never overwrites the baseline rating.

## 7. Booking References & Money Representation
- All monetary values are stored and calculated in integer cents (`*_cents`) to avoid floating-point drift.
- Booking references use `crypto.randomBytes` with an unambiguous uppercase alphabet (`AUR-XXXX-XXXX`), retried up to 5 times on unique constraint violation (`23505`).

## 8. Destinations, Seed Pipeline & Self-Hosted WebP Media (Phase P2)
- **Normalized Geography**: Added a `destinations` table (`slug`, `name`, `country`, `region`, `latitude`, `longitude`, `hero_image`, `description`) indexed on `slug`, `region`, and `country`, linked from `hotels.destination_id` (`ON DELETE RESTRICT`). Hotel list and detail endpoints left-join `destinations` to return `destinationSlug`, `region`, and coordinates from a single source of truth.
- **Seed Conversion Pipeline**: No legacy 106-hotel seed file existed in this workspace. `scripts/build-seed-data.ts` accepts `--input <path>` (defaulting to `scripts/source-hotels.json`), converts nightly USD prices to integer cents, verifies referenced local WebP pairs exist on disk, validates the full catalog against `seedCatalogSchema` (Zod), and writes `src/db/seed-data.json` with **18 destinations across 6 regions (including an India cluster: Udaipur, Jaipur, Alleppey), 36 hotels, and 108 rooms** (3+ room types per hotel). `src/db/seed.ts` loads `src/db/seed-data.json` and upserts destinations, hotels, and rooms idempotently.
- **Self-Hosted Responsive Images**: `scripts/optimize-images.ts` uses `sharp` to transcode all 18 destination photographs into `800px` and `1600px` WebP pairs under `/public/images/` (zero hotlinked external stock photos). `SafeImage` emits `srcset` and `sizes` automatically via `src/lib/images.ts`.
- **Interactive Maps & Transparency**: `/destinations` and `/destinations/:slug` render interactive Leaflet maps backed by OpenStreetMap tiles with custom charcoal/gold markers and HTML-escaped popups. A visible **Demo data** notice appears in the site footer disclosing that ratings and review counts are seeded synthetic data.

## 9. Stripe Auto-Refunds, Savepoint Safety & Opt-In Demo Guest Login (Phase P3)
- **Auto-Refunds Outside DB Locks**: Cancelling a confirmed paid booking (`POST /api/bookings/:id/cancel`) commits the `cancelled` state and releases PostgreSQL row locks before calling Stripe's refund API via `server/lib/refunds.ts` with a deterministic idempotency key (`refund-<bookingId>-<paymentIntentId>`). If Stripe keys are not configured, the booking is still cancelled and a concierge-review notification is recorded rather than faking a refund.
- **Savepoint-Protected `23P01` Conflicts & `charge.refunded`**: Inside `processStripeWebhookEvent`, confirming a booking on `payment_intent.succeeded` executes inside a nested Drizzle transaction (`SAVEPOINT`) so a `23P01` exclusion-constraint collision does not abort the outer transaction. The conflicting booking is cancelled, locks are released, and an automatic `duplicate` refund is issued. `charge.refunded` events mark the matching payment `refunded` idempotently.
- **Opt-In Non-Admin Guest Demo Login**: `POST /api/auth/demo` is disabled by default (`DEMO_LOGIN_ENABLED=false` returns `403`). When enabled for portfolio demos, it provisions/uses a passwordless `role: 'guest'` account (`password_hash = NULL`, refusing to operate on any non-guest account) and issues a standard JWT + `HttpOnly; SameSite=Lax` refresh session. `/login` checks `GET /api/auth/config` and renders the secondary demo button only when enabled.

## 10. SEO, Structured Logging, Optional Sentry & Readiness Probe (Phase P4)
- **Dynamic SEO & Structured Data**: Express serves `/robots.txt` and DB-backed `/sitemap.xml` (using the allowlisted canonical origin and XML escaping, proxied in `vercel.json`). `index.html` and `usePageMeta` maintain canonical URLs, OpenGraph/Twitter share tags with image metadata, and Schema.org JSON-LD (`WebSite`, `Hotel` with aggregate rating/price range, and `TouristDestination` with geo coordinates) injected safely via `script.textContent`.
- **Structured Logging & Correlation IDs**: `server/lib/logger.ts` configures `pino` + `pino-http` with sensitive header/field redaction (`authorization`, `cookie`, `set-cookie`, tokens, passwords, Stripe secrets). Each request gets a validated `x-request-id` (or generated UUID) echoed in the response and attached to unhandled `500` JSON errors. Health/readiness probes returning `200` are logged silently to avoid probe noise.
- **Optional Sentry & `/api/ready`**: `@sentry/node` initializes only when `SENTRY_DSN` is a valid HTTPS DSN. `/api/ready` checks PostgreSQL connectivity via `SELECT 1` and returns `200` or `503` without exposing internal DB error text; Render's `healthCheckPath` points to `/api/ready`.
