import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBookingReference, hashPassword, hashToken, verifyPassword } from './crypto.ts';

test('hashes and verifies passwords using salted scrypt', async () => {
  const hash = await hashPassword('CorrectHorseBatteryStaple!');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(await verifyPassword('CorrectHorseBatteryStaple!', hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
});

test('generates well-formatted unique booking references', () => {
  const refs = new Set<string>();
  for (let i = 0; i < 50; i++) {
    const ref = generateBookingReference();
    assert.match(ref, /^AUR-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    refs.add(ref);
  }
  assert.equal(refs.size, 50);
});

test('hashes tokens deterministically with SHA-256', () => {
  assert.equal(hashToken('sample'), hashToken('sample'));
  assert.notEqual(hashToken('sample-a'), hashToken('sample-b'));
});
