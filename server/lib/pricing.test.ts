import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePriceBreakdown,
  determineLoyaltyTier,
  SERVICE_FEE_CENTS,
  type PromoRule,
} from './pricing.ts';

test('calculates subtotal, 12% tax, service fee, total, and loyalty points accurately', () => {
  const result = calculatePriceBreakdown(100000, 3);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.subtotalCents, 300000);
  assert.equal(result.value.discountCents, 0);
  assert.equal(result.value.taxCents, 36000);
  assert.equal(result.value.serviceFeeCents, SERVICE_FEE_CENTS);
  assert.equal(result.value.totalCents, 300000 + 36000 + SERVICE_FEE_CENTS);
  assert.equal(result.value.estimatedPoints, 6000);
});

test('applies percentage promo capped by maxDiscountCents', () => {
  const promo: PromoRule = {
    code: 'AUREA10',
    discountType: 'percent',
    discountValue: 10,
    minSubtotalCents: 50000,
    maxDiscountCents: 20000,
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    usageLimit: 10,
    timesUsed: 2,
    active: true,
  };
  const result = calculatePriceBreakdown(150000, 2, promo, new Date('2026-12-01T00:00:00Z'));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.subtotalCents, 300000);
  assert.equal(result.value.discountCents, 20000); // capped from 30000
  assert.equal(result.value.taxableAmountCents, 280000);
  assert.equal(result.value.taxCents, 33600);
});

test('rejects expired, inactive, exhausted, and below-minimum promos', () => {
  const basePromo: PromoRule = {
    code: 'SAVE',
    discountType: 'fixed_cents',
    discountValue: 25000,
    minSubtotalCents: 100000,
    maxDiscountCents: null,
    expiresAt: null,
    usageLimit: 5,
    timesUsed: 0,
    active: true,
  };
  const now = new Date('2026-12-21T00:00:00Z');

  assert.equal(
    calculatePriceBreakdown(100000, 2, { ...basePromo, active: false }, now).ok,
    false,
  );
  assert.equal(
    calculatePriceBreakdown(100000, 2, { ...basePromo, expiresAt: new Date('2026-01-01T00:00:00Z') }, now).ok,
    false,
  );
  assert.equal(
    calculatePriceBreakdown(100000, 2, { ...basePromo, timesUsed: 5 }, now).ok,
    false,
  );
  assert.equal(
    calculatePriceBreakdown(40000, 1, basePromo, now).ok,
    false,
  );
});

test('rejects invalid nights or non-positive room rate', () => {
  assert.equal(calculatePriceBreakdown(10000, 0).ok, false);
  assert.equal(calculatePriceBreakdown(10000, 61).ok, false);
  assert.equal(calculatePriceBreakdown(0, 2).ok, false);
  assert.equal(calculatePriceBreakdown(-5000, 2).ok, false);
});

test('determines loyalty tiers at thresholds', () => {
  assert.equal(determineLoyaltyTier(0), 'silver');
  assert.equal(determineLoyaltyTier(1499), 'silver');
  assert.equal(determineLoyaltyTier(1500), 'gold');
  assert.equal(determineLoyaltyTier(4999), 'gold');
  assert.equal(determineLoyaltyTier(5000), 'platinum');
});
