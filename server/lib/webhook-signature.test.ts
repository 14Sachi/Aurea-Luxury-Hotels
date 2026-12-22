import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env['STRIPE_SECRET_KEY'] = 'sk_test_signature_check_only';
process.env['STRIPE_WEBHOOK_SECRET'] = 'whsec_signature_check_only';

test('POST /api/payments/webhook rejects missing and invalid stripe-signature headers with 400', async () => {
  const { createApiApp } = await import('../app.ts');
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const payload = JSON.stringify({ id: 'evt_forged', type: 'payment_intent.succeeded' });

    const missingRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    assert.equal(missingRes.status, 400);

    const invalidRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': 't=1700000000,v1=deadbeef',
      },
      body: payload,
    });
    assert.equal(invalidRes.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
