import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from '../app.ts';
import { requireAdmin, type AuthRequest } from '../middleware/auth.ts';
import { ApiError } from '../errors.ts';

test('requireAdmin blocks unauthenticated and guest users and allows admins', () => {
  let errUnauth: unknown = null;
  requireAdmin({} as AuthRequest, {} as never, (e) => {
    errUnauth = e;
  });
  assert.ok(errUnauth instanceof ApiError);
  assert.equal((errUnauth as ApiError).statusCode, 401);

  let errGuest: unknown = null;
  requireAdmin(
    {
      user: {
        id: 2,
        email: 'guest@example.com',
        fullName: 'Guest',
        role: 'guest',
        loyaltyPoints: 0,
        loyaltyTier: 'silver',
      },
    } as AuthRequest,
    {} as never,
    (e) => {
      errGuest = e;
    },
  );
  assert.ok(errGuest instanceof ApiError);
  assert.equal((errGuest as ApiError).statusCode, 403);

  let errAdmin: unknown = undefined;
  requireAdmin(
    {
      user: {
        id: 1,
        email: 'admin@example.com',
        fullName: 'Admin',
        role: 'admin',
        loyaltyPoints: 0,
        loyaltyTier: 'platinum',
      },
    } as AuthRequest,
    {} as never,
    (e) => {
      errAdmin = e;
    },
  );
  assert.equal(errAdmin, undefined);
});

test('HTTP integration: health, OpenAPI docs, auth guards, and Zod validation', async () => {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const base = `http://127.0.0.1:${addr.port}`;

    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.match(health.headers.get('content-security-policy') ?? '', /default-src 'self'/);

    const spec = await fetch(`${base}/api/openapi.json`);
    assert.equal(spec.status, 200);
    const specJson = (await spec.json()) as { openapi: string };
    assert.equal(specJson.openapi, '3.1.0');

    const docs = await fetch(`${base}/api/docs`);
    assert.equal(docs.status, 200);
    assert.match(await docs.text(), /AUREA API Reference/);

    const protectedBookings = await fetch(`${base}/api/bookings`);
    assert.equal(protectedBookings.status, 401);

    const protectedAdmin = await fetch(`${base}/api/admin/stats`);
    assert.equal(protectedAdmin.status, 401);

    const badLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bad', password: '' }),
    });
    assert.equal(badLogin.status, 400);
    const errBody = (await badLogin.json()) as { code: string; fieldErrors?: Record<string, string[]> };
    assert.equal(errBody.code, 'VALIDATION_ERROR');
    assert.ok(errBody.fieldErrors?.email);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
