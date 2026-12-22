# Deploying AUREA (Free-Tier Portfolio Stack)

Recommended production architecture:
- **PostgreSQL**: [Neon](https://neon.tech) or [Supabase](https://supabase.com) (managed Postgres 16 with TLS)
- **API Server**: [Render](https://render.com) (`render.yaml`, Node 22 free tier)
- **Frontend SPA**: [Vercel](https://vercel.com) (`vercel.json`, rewrites `/api/*` to Render so browser cookies remain same-origin)

---

## 1. Provision PostgreSQL (Neon or Supabase)

1. Create a new PostgreSQL 16 database.
2. Copy the pooled or direct `DATABASE_URL` connection string (`postgresql://...`).
   - AUREA automatically enables verified TLS (`rejectUnauthorized: true`) for all non-local hosts.
3. Run migrations and seed the catalog from your local machine against the new database:

```bash
DATABASE_URL="postgresql://..." npm run db:migrate
DATABASE_URL="postgresql://..." SEED_ADMIN_EMAIL="admin@yourdomain.com" SEED_ADMIN_PASSWORD="choose-a-strong-password" npm run db:seed
```

This creates all tables, installs `btree_gist`, domain `CHECK` constraints, `bookings_no_overlap`, the weighted rating trigger, `loyalty_ledger` uniqueness index, and idempotently seeds **18 destinations, 36 hotels, and 108 rooms**.

---

## 2. Deploy API on Render

1. Connect your repository in Render and create a **Blueprint** from `render.yaml` (or a Node Web Service).
2. Configure required environment variables:
   - `NODE_ENV=production`
   - `STRICT_ENV=true`
   - `DATABASE_URL` — Neon/Supabase connection string
   - `JWT_SECRET` — generated automatically by Render (min 16 chars; `openssl rand -hex 32`)
   - `FRONTEND_ORIGIN` — exact Vercel production URL (e.g. `https://aurea.vercel.app`, never `*`)
   - `ADMIN_EMAILS` — comma-separated admin email(s)
3. Optional demo guest login (portfolio preview):
   - Set `DEMO_LOGIN_ENABLED=true` to show a secondary **"Continue as demo guest"** button on `/login`.
   - `DEMO_GUEST_EMAIL` defaults to `demo@aurea.local`. The demo endpoint refuses to run for any admin account and creates a passwordless `role: 'guest'` session only.
4. Optional Stripe test-mode payments & auto-refunds:
   - `STRIPE_SECRET_KEY=sk_test_...`
   - `STRIPE_WEBHOOK_SECRET=whsec_...`
   - `VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...`
   - Health check path is `/api/health`.

---

## 3. Configure Stripe Webhook

1. In the Stripe Dashboard (Test Mode) → **Developers → Webhooks → Add endpoint**:
   - Endpoint URL: `https://<your-render-service>.onrender.com/api/payments/webhook`
   - Events to subscribe:
     - `payment_intent.succeeded`
     - `payment_intent.payment_failed`
     - `charge.refunded`
2. Copy the signing secret (`whsec_...`) into Render's `STRIPE_WEBHOOK_SECRET`.
3. Behavior:
   - Bookings are confirmed **only** after Stripe's signed `payment_intent.succeeded` webhook matches `booking.total_cents`.
   - Cancelling a confirmed paid booking or hitting a `23P01` date-overlap race automatically issues a Stripe refund with a deterministic idempotency key.

---

## 4. Deploy Frontend on Vercel

1. Update the destination URL in `vercel.json` if your Render service name differs from `https://aurea-api.onrender.com`.
2. Import the repository in Vercel with framework preset **Vite** (`npm run build`, output directory `dist`).
3. Add `VITE_STRIPE_PUBLISHABLE_KEY` if you want Stripe Elements enabled on `/checkout/:bookingId`.
4. Deploy. Vercel serves the SPA and WebP images with immutable caching and proxies `/api/*` to Render on the same origin so `HttpOnly; SameSite=Lax; Secure` refresh cookies work seamlessly.

---

## 5. Post-Deploy Verification Checklist

- `GET https://<vercel-domain>/api/health` returns `{"status":"ok"}`.
- `GET https://<vercel-domain>/api/destinations` returns 18 destinations and 6 regions.
- `GET https://<vercel-domain>/api/auth/config` reflects your `DEMO_LOGIN_ENABLED` setting.
- `POST https://<render-domain>/api/payments/webhook` with an invalid signature returns `400`.
- Run Playwright E2E against a deployed preview or CI: `PLAYWRIGHT_BASE_URL=https://<vercel-domain> npm run test:e2e`.
