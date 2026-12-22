import { Link } from 'react-router-dom';
import { Heart, Star } from 'lucide-react';
import type { HotelSummary } from '../lib/api/types.ts';
import { categoryLabel, formatUsd } from '../lib/format.ts';
import { SafeImage } from './SafeImage.tsx';

interface HotelCardProps {
  hotel: HotelSummary;
  saved?: boolean;
  onToggleWishlist?: (hotelId: number, nextSaved: boolean) => void;
  searchQuery?: string;
}

export function HotelCard({ hotel, saved = false, onToggleWishlist, searchQuery = '' }: HotelCardProps) {
  const href = `/hotels/${hotel.slug}${searchQuery}`;

  return (
    <article className="group flex flex-col">
      <div className="relative aspect-[4/3] overflow-hidden bg-[#EFECE6]">
        <Link to={href} className="block h-full w-full" aria-label={`View ${hotel.name} in ${hotel.destination}`}>
          <SafeImage
            src={hotel.heroImage}
            alt={`${hotel.name} in ${hotel.destination}, ${hotel.country}`}
            width={640}
            height={480}
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        </Link>
        {onToggleWishlist && (
          <button
            type="button"
            onClick={() => onToggleWishlist(hotel.id, !saved)}
            aria-label={saved ? `Remove ${hotel.name} from wishlist` : `Save ${hotel.name} to wishlist`}
            aria-pressed={saved}
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F8F6F2]/90 text-[#1A1815] transition-colors hover:bg-[#F8F6F2]"
          >
            <Heart
              className={`h-4 w-4 ${saved ? 'fill-[#8C6D14] text-[#8C6D14]' : 'text-[#1A1815]'}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-4">
        <h3 className="font-serif text-2xl leading-snug text-[#1A1815]">
          <Link to={href} className="transition-colors hover:text-[#8C6D14]">
            {hotel.name}
          </Link>
        </h3>
        <span className="flex shrink-0 items-center gap-1 text-sm font-medium tabular-nums text-[#1A1815]">
          <Star className="h-3.5 w-3.5 fill-[#D4AF37] text-[#D4AF37]" aria-hidden="true" />
          {hotel.rating.toFixed(2)}
        </span>
      </div>

      <p className="mt-1 text-xs text-[#5C564D]">
        {hotel.destination}, {hotel.country}
        <span className="mx-2" aria-hidden="true">·</span>
        {categoryLabel(hotel.category)}
      </p>

      <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-[#5C564D]">
        {hotel.description}
      </p>

      <div className="mt-auto flex items-baseline justify-between border-t border-[#1A1815]/10 pt-3.5 text-sm">
        <span className="text-xs text-[#5C564D] tabular-nums">{hotel.reviewCount} reviews</span>
        <span className="font-semibold tabular-nums text-[#1A1815]">
          From {formatUsd(hotel.minPriceCents)} <span className="font-normal text-[#5C564D]">/ night</span>
        </span>
      </div>
    </article>
  );
}
