import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNights,
  computeHoldExpiry,
  dateRangesOverlap,
  isBookingHoldActive,
  isUuid,
  parseIsoDate,
  parsePositiveInt,
  validateBookingDates,
} from './bookings.ts';

test('validates ISO calendar dates and rejects invalid calendar values', () => {
  assert.ok(parseIsoDate('2027-02-28'));
  assert.equal(parseIsoDate('2027-02-29'), null);
  assert.equal(parseIsoDate('2027-13-01'), null);
  assert.equal(parseIsoDate('21-12-2026'), null);
});

test('enforces check-in not in the past and check-out after check-in', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  assert.equal(validateBookingDates('2026-12-20', '2026-12-22', now).ok, false);
  assert.equal(validateBookingDates('2026-12-21', '2026-12-21', now).ok, false);
  assert.equal(validateBookingDates('2026-12-25', '2026-12-23', now).ok, false);

  const valid = validateBookingDates('2026-12-21', '2026-12-24', now);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.nights, 3);
  assert.equal(calculateNights('2027-05-01', '2027-05-06'), 5);
});

test('matches PostgreSQL half-open daterange overlap semantics', () => {
  // Back-to-back check-out / check-in does NOT overlap
  assert.equal(dateRangesOverlap('2027-01-01', '2027-01-05', '2027-01-05', '2027-01-08'), false);
  // Overlapping interior
  assert.equal(dateRangesOverlap('2027-01-01', '2027-01-05', '2027-01-04', '2027-01-08'), true);
  // Contained stay
  assert.equal(dateRangesOverlap('2027-01-01', '2027-01-10', '2027-01-03', '2027-01-05'), true);
});

test('handles 15-minute pending booking hold expiry correctly', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  const expiry = computeHoldExpiry(now);
  assert.equal(expiry.getTime() - now.getTime(), 15 * 60_000);

  assert.equal(isBookingHoldActive('confirmed', null, now), true);
  assert.equal(isBookingHoldActive('completed', null, now), true);
  assert.equal(isBookingHoldActive('cancelled', expiry, now), false);
  assert.equal(isBookingHoldActive('pending', expiry, now), true);
  assert.equal(isBookingHoldActive('pending', new Date('2026-12-21T09:59:59Z'), now), false);
});

test('validates UUIDs and positive integer IDs', () => {
  assert.equal(isUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isUuid('not-a-uuid'), false);
  assert.equal(parsePositiveInt('42'), 42);
  assert.equal(parsePositiveInt('0'), null);
  assert.equal(parsePositiveInt('-3'), null);
  assert.equal(parsePositiveInt('12abc'), null);
});
