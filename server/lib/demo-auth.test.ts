import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';

const hasDatabase = Boolean(process.env['DATABASE_URL']?.trim());
const demoEmail = `p3-demo-${crypto.randomBytes(4).toString('hex')}@aurea.local`;

// Configure opt-in demo login BEFORE importing env/app modules in this isolated test worker.
process.env['DEMO_LOGIN_ENABLED'] = 'true';
process.env['DEMO_GUEST_EMAIL'] = demoEmail;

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

test('opt-in demo login creates passwordless guest session and never grants admin', { skip: !hasDatabase }, async () => {
  const { db } = await import('../../src/db/index.ts');
  const { refreshTokens, users } = await import('../../src/db/schema.ts');
  const { eq } = await import('drizzle-orm');

  try {
    await withServer(async (baseUrl) => {
      const cfgRes = await fetch(`${baseUrl}/api/auth/config`);
      assert.equal(cfgRes.status, 200);
      const cfg = (await cfgRes.json()) as { demoLoginEnabled: boolean };
      assert.equal(cfg.demoLoginEnabled, true);

      const demoRes = await fetch(`${baseUrl}/api/auth/demo`, { method: 'POST' });
      assert.equal(demoRes.status, 200);
      const setCookie = demoRes.headers.get('set-cookie') ?? '';
      assert.match(setCookie, /aurea_refresh_token=/);
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Lax/i);

      const body = (await demoRes.json()) as {
        accessToken: string;
        user: { id: number; email: string; role: string };
      };
      assert.equal(body.user.email, demoEmail);
      assert.equal(body.user.role, 'guest');

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${body.accessToken}` },
      });
      assert.equal(meRes.status, 200);

      // Password login against the demo account must fail since passwordHash is null.
      const pwRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: demoEmail, password: 'any-password' }),
      });
      assert.equal(pwRes.status, 401);

      // Guardrail: if the configured demo email were ever an admin, demo login must refuse.
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, body.user.id));
      const refuseRes = await fetch(`${baseUrl}/api/auth/demo`, { method: 'POST' });
      assert.equal(refuseRes.status, 403);
      const refuseBody = (await refuseRes.json()) as { code: string };
      assert.equal(refuseBody.code, 'DEMO_ACCOUNT_MISCONFIGURED');
    });
  } finally {
    const [demoUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, demoEmail)).limit(1);
    if (demoUser) {
      await db.delete(refreshTokens).where(eq(refreshTokens.userId, demoUser.id));
      await db.delete(users).where(eq(users.id, demoUser.id));
    }
  }
});
