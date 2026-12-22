export const TAX_RATE = 0.12;
export const SERVICE_FEE_CENTS = 4500;
export const POINTS_PER_DOLLAR = 2;

export interface PromoRule {
  code: string;
  discountType: 'percent' | 'fixed_cents';
  discountValue: number;
  minSubtotalCents: number;
  maxDiscountCents: number | null;
  expiresAt: Date | null;
  usageLimit: number | null;
  timesUsed: number;
  active: boolean;
}

export interface PriceBreakdown {
  nights: number;
  nightlyRateCents: number;
  subtotalCents: number;
  promoCode: string | null;
  discountCents: number;
  taxableAmountCents: number;
  taxCents: number;
  serviceFeeCents: number;
  totalCents: number;
  estimatedPoints: number;
}

export interface PricingError {
  code: 'INVALID_NIGHTS' | 'INVALID_RATE' | 'PROMO_INACTIVE' | 'PROMO_EXPIRED' | 'PROMO_LIMIT' | 'PROMO_MIN_SUBTOTAL';
  message: string;
}

export function calculatePriceBreakdown(
  nightlyRateCents: number,
  nights: number,
  promo: PromoRule | null = null,
  now: Date = new Date(),
): { ok: true; value: PriceBreakdown } | { ok: false; error: PricingError } {
  if (!Number.isInteger(nights) || nights < 1 || nights > 60) {
    return { ok: false, error: { code: 'INVALID_NIGHTS', message: 'Stay length must be between 1 and 60 nights.' } };
  }
  if (!Number.isInteger(nightlyRateCents) || nightlyRateCents <= 0) {
    return { ok: false, error: { code: 'INVALID_RATE', message: 'Room rate must be a positive integer.' } };
  }

  const subtotalCents = nightlyRateCents * nights;
  let discountCents = 0;
  let appliedCode: string | null = null;

  if (promo) {
    if (!promo.active) {
      return { ok: false, error: { code: 'PROMO_INACTIVE', message: 'Promo code is no longer active.' } };
    }
    if (promo.expiresAt && promo.expiresAt.getTime() <= now.getTime()) {
      return { ok: false, error: { code: 'PROMO_EXPIRED', message: 'Promo code has expired.' } };
    }
    if (promo.usageLimit !== null && promo.timesUsed >= promo.usageLimit) {
      return { ok: false, error: { code: 'PROMO_LIMIT', message: 'Promo code usage limit has been reached.' } };
    }
    if (subtotalCents < promo.minSubtotalCents) {
      return {
        ok: false,
        error: {
          code: 'PROMO_MIN_SUBTOTAL',
          message: `Promo code requires a minimum subtotal of $${(promo.minSubtotalCents / 100).toFixed(2)}.`,
        },
      };
    }

    if (promo.discountType === 'percent') {
      const clampedPct = Math.min(Math.max(promo.discountValue, 0), 100);
      discountCents = Math.round((subtotalCents * clampedPct) / 100);
    } else {
      discountCents = promo.discountValue;
    }

    if (promo.maxDiscountCents !== null) {
      discountCents = Math.min(discountCents, promo.maxDiscountCents);
    }
    discountCents = Math.min(Math.max(discountCents, 0), subtotalCents);
    appliedCode = promo.code;
  }

  const taxableAmountCents = subtotalCents - discountCents;
  const taxCents = Math.round(taxableAmountCents * TAX_RATE);
  const serviceFeeCents = SERVICE_FEE_CENTS;
  const totalCents = taxableAmountCents + taxCents + serviceFeeCents;
  const estimatedPoints = Math.floor((taxableAmountCents / 100) * POINTS_PER_DOLLAR);

  return {
    ok: true,
    value: {
      nights,
      nightlyRateCents,
      subtotalCents,
      promoCode: appliedCode,
      discountCents,
      taxableAmountCents,
      taxCents,
      serviceFeeCents,
      totalCents,
      estimatedPoints,
    },
  };
}

export function determineLoyaltyTier(points: number): 'silver' | 'gold' | 'platinum' {
  if (points >= 5000) return 'platinum';
  if (points >= 1500) return 'gold';
  return 'silver';
}
