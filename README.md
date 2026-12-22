# AUREA — Luxury Hotel Booking Platform

A production-grade editorial luxury hotel booking platform featuring **18 destinations across 6 regions (including an India cluster), 36 curated hotels, and 108 rooms**, built with React 19, TypeScript (strict), Tailwind CSS 4, Express, Drizzle ORM, PostgreSQL 16, and Stripe.

## Highlights
- **Global Discovery & Interactive Maps**: Explore destinations by region, country, and amenities with interactive Leaflet + OpenStreetMap maps and self-hosted responsive WebP photography (`800w` & `1600w` `srcset`).
- **Double-Layer Booking Safety**: Serialized room-row locking (`SELECT ... FOR UPDATE`), half-open `daterange` overlap checks, PostgreSQL `btree_gist` exclusion constraint (`bookings_no_overlap`), and 15-minute pending hold expiry.
- **Stripe Test-Mode Payments & Auto-Refunds**: Server-computed pricing (promo codes, 12% tax, service fee), signed webhook confirmation (`stripe.webhooks.constructEvent`) inside a PostgreSQL savepoint, idempotent `charge.refunded` tracking, and automatic refunds on confirmed cancellations or `23P01` conflicts.
- **Security & Auth**: Short-lived in-memory JWTs + rotating `HttpOnly; SameSite=Lax` refresh cookies (`Secure` in production), `scrypt` password hashing, CSRF origin/header guards, Helmet CSP, explicit CORS allowlist, rate limiting, and optional guest-only demo login (`DEMO_LOGIN_ENABLED`).
- **SEO & Observability**: Dynamic DB-backed `/sitemap.xml` and `/robots.txt`, per-page OpenGraph/Twitter tags, canonical URLs, Schema.org JSON-LD (`WebSite`, `Hotel`, `TouristDestination`), structured `pino` JSON logging with `x-request-id` correlation and secret redaction, optional Sentry reporting (`SENTRY_DSN`), and `/api/health` + `/api/ready` probes.

## Architecture

```mermaid
flowchart LR
  Web["React 19 + Vite SPA\n(TanStack Query, RHF + Zod, Leaflet, Stripe Elements)"]
  API["Express + TypeScript API\n(pino + x-request-id, Helmet CSP, CORS, Zod)"]
  DB[("PostgreSQL 16\n(btree_gist exclusion, weighted rating trigger)")]
  Stripe["Stripe Test Mode\n(PaymentIntent, Signed Webhooks, Auto-Refunds)"]

  Web -->|"Bearer JWT + HttpOnly SameSite=Lax Cookie"| API
  Web -->|"Card entry via Stripe Elements"| Stripe
  Stripe -->|"Signed Raw Webhook"| API
  API -->|"Parameterized Drizzle Queries"| DB
```

## Quick Start

```bash
cp .env.example .env      # Set JWT_SECRET (e.g. openssl rand -hex 32)
npm ci && npm run build
docker compose up --build # Starts Postgres, runs migrations, launches API & Nginx
```

Seed the 18 destinations, 36 hotels, and 108 rooms idempotently:

```bash
npm run db:seed
```

- **App (same origin)**: `http://localhost:8080` (Nginx) or `http://localhost:3000` (Express)
- **Health / Readiness**: `/api/health` · `/api/ready`
- **API Docs**: `/api/docs` · `/api/openapi.json`
- **SEO**: `/sitemap.xml` · `/robots.txt`

## Environment Variables

| Variable | Required in Prod | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | `development` or `production` |
| `STRICT_ENV` | Recommended | Set `true` to fail fast on missing secrets outside `production` |
| `FRONTEND_ORIGIN` | Yes | Explicit CORS allowlist origin (never `*`) |
| `DATABASE_URL` | Yes | PostgreSQL URL (verified TLS enabled automatically for non-local hosts) |
| `JWT_SECRET` | Yes | Signing key for `15m` access tokens (min 16 chars, no default) |
| `ADMIN_EMAILS` | Optional | Comma-separated emails granted `admin` role |
| `DEMO_LOGIN_ENABLED` | Optional | Set `true` to show non-admin guest demo login on `/login` (default `false`) |
| `DEMO_GUEST_EMAIL` | Optional | Email for demo guest account (default `demo@aurea.local`) |
| `STRIPE_SECRET_KEY` | For payments | Stripe secret key (`sk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | For payments | Stripe webhook signing secret (`whsec_...`) |
| `VITE_STRIPE_PUBLISHABLE_KEY` | For payments | Stripe publishable key (`pk_test_...`) |
| `LOG_LEVEL` | Optional | `debug`, `info` (default), `warn`, `error`, or `silent` |
| `SENTRY_DSN` | Optional | HTTPS Sentry DSN for unhandled server errors |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Optional | Credentials hashed via `scrypt` when seeding an admin user |
| `SEED_GUEST_EMAIL` / `SEED_GUEST_PASSWORD` | Optional | Credentials hashed via `scrypt` when seeding a guest user |

## Scripts & Verification

```bash
npm run lint       # Strict TypeScript check (server, client, and e2e)
npm test           # Unit + live PostgreSQL integration suite (40 tests)
npm run build      # Production Vite build (including 36 WebP image assets)
npm run test:e2e   # Playwright end-to-end happy path (runs in CI)
npm run db:migrate # Drizzle migrations + constraints/triggers SQL
npm run db:seed    # Idempotent catalog seed from src/db/seed-data.json
```

GitHub Actions (`.github/workflows/ci.yml`) spins up `postgres:16-alpine`, runs `npm ci`, typecheck, `db:migrate`, `db:seed`, `npm test`, `npm run build`, and Playwright Chromium E2E tests.

## Documentation
- [`docs/DECISIONS.md`](./docs/DECISIONS.md) — Architecture and design decisions (P0–P4)
- [`docs/DEPLOY.md`](./docs/DEPLOY.md) — Step-by-step free-tier deploy guide (Neon/Supabase + Render + Vercel + Stripe webhook)
- [`docs/CREDITS.md`](./docs/CREDITS.md) — Media provenance and WebP asset pipeline

## Known Limitations
- Live Stripe checkout and refunds require `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `VITE_STRIPE_PUBLISHABLE_KEY` (when absent, payment intent creation returns `503` and cancelled paid stays queue a concierge-review notification instead of faking success).
- Ratings and review counts are synthetic demo data, disclosed in the application footer.
- `npm audit --omit=dev` reports 4 moderate upstream findings under `drizzle-kit` → `@esbuild-kit/esm-loader` → `esbuild <=0.24.2` (no non-breaking fix available; no `--force` applied).
