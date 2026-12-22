import type { PriceQuote } from '../../lib/api/types.ts';
import { formatUsd } from '../../lib/format.ts';

export function PriceBreakdown({ quote }: { quote: PriceQuote }) {
  return (
    <dl className="space-y-3 text-sm">
      <div className="flex justify-between gap-4 text-[#5C564D]">
        <dt className="tabular-nums">
          {formatUsd(quote.nightlyRateCents, true)} × {quote.nights} {quote.nights === 1 ? 'night' : 'nights'}
        </dt>
        <dd className="tabular-nums text-[#1A1815]">{formatUsd(quote.subtotalCents, true)}</dd>
      </div>

      {quote.discountCents > 0 && (
        <div className="flex justify-between gap-4 text-[#8C6D14]">
          <dt>Promo savings ({quote.promoCode})</dt>
          <dd className="tabular-nums">−{formatUsd(quote.discountCents, true)}</dd>
        </div>
      )}

      <div className="flex justify-between gap-4 text-[#5C564D]">
        <dt>Taxes (12%)</dt>
        <dd className="tabular-nums text-[#1A1815]">{formatUsd(quote.taxCents, true)}</dd>
      </div>

      <div className="flex justify-between gap-4 text-[#5C564D]">
        <dt>Estate service fee</dt>
        <dd className="tabular-nums text-[#1A1815]">{formatUsd(quote.serviceFeeCents, true)}</dd>
      </div>

      <div className="flex justify-between gap-4 border-t border-[#1A1815]/15 pt-3 text-base font-semibold text-[#1A1815]">
        <dt>Total (USD)</dt>
        <dd className="tabular-nums">{formatUsd(quote.totalCents, true)}</dd>
      </div>

      <div className="flex justify-between gap-4 pt-1 text-xs text-[#5C564D]">
        <dt>AUREA Points earned on completion</dt>
        <dd className="font-medium tabular-nums text-[#8C6D14]">
          +{quote.estimatedPoints.toLocaleString()} pts
        </dd>
      </div>
    </dl>
  );
}
