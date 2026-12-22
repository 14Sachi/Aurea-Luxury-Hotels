import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Heart, MapPin, Star, Users, Maximize2, BedDouble } from 'lucide-react';
import { SafeImage } from '../components/SafeImage.tsx';
import { EmptyState, ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import {
  useHotelDetailQuery,
  useToggleWishlistMutation,
  useWishlistQuery,
} from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { addDaysIso, categoryLabel, formatShortDate, formatUsd } from '../lib/format.ts';

export default function HotelDetailPage() {
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useHotelDetailQuery(id);
  const wishlistQuery = useWishlistQuery();
  const toggleWishlist = useToggleWishlistMutation();

  const hotel = data?.hotel;
  usePageMeta(
    hotel ? `${hotel.name} — AUREA` : 'Sanctuary — AUREA',
    hotel?.description ?? 'Explore rooms, amenities, and verified guest impressions.',
    hotel
      ? {
          image: hotel.heroImage,
          canonicalPath: `/hotels/${hotel.slug}`,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'Hotel',
            name: hotel.name,
            description: hotel.description,
            image: hotel.heroImage,
            address: {
              '@type': 'PostalAddress',
              streetAddress: hotel.address,
              addressLocality: hotel.city,
              addressCountry: hotel.country,
            },
            ...(Number(hotel.reviewCount) > 0
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: Number(hotel.rating),
                    reviewCount: Number(hotel.reviewCount),
                    bestRating: 5,
                    worstRating: 1,
                  },
                }
              : {}),
            ...(hotel.minPriceCents > 0
              ? { priceRange: `From $${Math.round(hotel.minPriceCents / 100)} / night` }
              : {}),
          },
        }
      : undefined,
  );

  if (isLoading) return <PageLoader label="Loading sanctuary details..." />;
  if (isError) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16">
        <ErrorBanner message="Could not load this sanctuary." onRetry={() => void refetch()} />
      </div>
    );
  }
  if (!hotel) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16">
        <EmptyState
          title="Sanctuary not found"
          description="This property may have been moved or retired from our collection."
          action={
            <Link to="/hotels" className="bg-[#1A1815] px-5 py-2.5 text-xs font-medium text-[#F8F6F2]">
              Return to collection
            </Link>
          }
        />
      </div>
    );
  }

  const saved = (wishlistQuery.data?.data ?? []).some((w) => w.hotelId === hotel.id);
  const checkIn = searchParams.get('checkIn') || addDaysIso(14);
  const checkOut = searchParams.get('checkOut') || addDaysIso(17);
  const guests = searchParams.get('guests') || '2';
  const reserveQs = `?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&guests=${encodeURIComponent(guests)}`;

  return (
    <div className="mx-auto max-w-6xl px-6 py-12">
      <Link
        to="/hotels"
        className="mb-8 inline-flex items-center gap-2 text-xs font-medium text-[#5C564D] hover:text-[#1A1815]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to collection
      </Link>

      {/* Hero Header */}
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-end">
        <div>
          <p className="text-xs font-medium text-[#8C6D14]">
            {categoryLabel(hotel.category)}
            <span className="mx-2" aria-hidden="true">·</span>
            {hotel.city}, {hotel.country}
          </p>
          <h1 className="mt-2 font-serif text-4xl text-[#1A1815] md:text-5xl">{hotel.name}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-3 text-sm text-[#5C564D]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-[#8C6D14]" aria-hidden="true" />
              {hotel.address}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-medium tabular-nums text-[#1A1815]">
              <Star className="h-4 w-4 fill-[#D4AF37] text-[#D4AF37]" aria-hidden="true" />
              {hotel.rating.toFixed(2)} ({hotel.reviewCount} reviews)
            </span>
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[#1A1815]/10 pt-4 lg:justify-end lg:border-t-0 lg:pt-0">
          <div className="lg:text-right">
            <p className="text-xs text-[#5C564D]">Nightly from</p>
            <p className="font-serif text-3xl tabular-nums text-[#1A1815]">
              {formatUsd(hotel.minPriceCents)}
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => toggleWishlist.mutate({ hotelId: hotel.id, nextSaved: !saved })}
              aria-pressed={saved}
              className="inline-flex items-center gap-2 border border-[#1A1815]/25 px-4 py-2.5 text-xs font-medium text-[#1A1815] transition-colors hover:border-[#1A1815]"
            >
              <Heart className={`h-4 w-4 ${saved ? 'fill-[#8C6D14] text-[#8C6D14]' : ''}`} aria-hidden="true" />
              {saved ? 'Saved' : 'Save'}
            </button>
          )}
        </div>
      </div>

      {/* Main Image */}
      <div className="mt-8 aspect-[16/9] overflow-hidden bg-[#EFECE6]">
        <SafeImage
          src={hotel.heroImage}
          alt={`${hotel.name} exterior and grounds`}
          width={1280}
          height={720}
          eager
          className="h-full w-full object-cover"
        />
      </div>

      {/* Description & Amenities */}
      <div className="mt-14 grid gap-12 border-b border-[#1A1815]/10 pb-14 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="font-serif text-2xl text-[#1A1815]">About the sanctuary</h2>
          <p className="mt-4 max-w-prose text-base leading-relaxed text-[#5C564D]">
            {hotel.description}
          </p>
        </div>
        <div>
          <h2 className="font-serif text-2xl text-[#1A1815]">Estate amenities</h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm text-[#5C564D]">
            {hotel.amenities.map((item) => (
              <li key={item} className="border-b border-[#1A1815]/10 pb-2">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Suites & Rooms */}
      <section className="mt-14" aria-labelledby="suites-heading">
        <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h2 id="suites-heading" className="font-serif text-3xl text-[#1A1815]">
            Suites & residences
          </h2>
          <p className="text-xs text-[#5C564D]">
            Showing rates for {formatShortDate(checkIn)} – {formatShortDate(checkOut)} · {guests} guests
          </p>
        </div>

        <div className="divide-y divide-[#1A1815]/10 border-y border-[#1A1815]/10">
          {data!.rooms.map((room) => (
            <article key={room.id} className="grid gap-8 py-8 md:grid-cols-[300px_1fr_auto] md:items-center">
              <div className="aspect-[4/3] overflow-hidden bg-[#EFECE6]">
                <SafeImage
                  src={room.imageUrl}
                  alt={`${room.name} at ${hotel.name}`}
                  width={480}
                  height={360}
                  className="h-full w-full object-cover"
                />
              </div>
              <div>
                <p className="text-xs text-[#8C6D14]">{room.roomType}</p>
                <h3 className="mt-1 font-serif text-2xl text-[#1A1815]">{room.name}</h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5C564D]">
                  {room.description}
                </p>
                <div className="mt-4 flex flex-wrap gap-5 text-xs text-[#5C564D]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    Up to {room.maxGuests} guests
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {room.sizeSqm} m²
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <BedDouble className="h-3.5 w-3.5" aria-hidden="true" />
                    {room.bedConfig}
                  </span>
                </div>
              </div>
              <div className="flex flex-col items-start gap-3 md:items-end">
                <div className="md:text-right">
                  <p className="font-serif text-2xl tabular-nums text-[#1A1815]">
                    {formatUsd(room.pricePerNightCents)}
                  </p>
                  <p className="text-xs text-[#5C564D]">per night before taxes</p>
                </div>
                <Link
                  to={`/book/${hotel.id}/${room.id}${reserveQs}`}
                  className="whitespace-nowrap bg-[#1A1815] px-6 py-3 text-xs font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14]"
                >
                  Reserve suite
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Verified Guest Reviews */}
      <section className="mt-16" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading" className="font-serif text-3xl text-[#1A1815]">
          Verified guest impressions
        </h2>
        {data!.reviews.length === 0 ? (
          <p className="mt-4 text-sm text-[#5C564D]">
            Rated {hotel.rating.toFixed(2)} across {hotel.reviewCount} historical stays. Be the first to leave a verified review after completing your visit.
          </p>
        ) : (
          <div className="mt-8 grid gap-8 md:grid-cols-2">
            {data!.reviews.map((rev) => (
              <article key={rev.id} className="border border-[#1A1815]/10 bg-[#EFECE6]/40 p-6">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="font-serif text-xl text-[#1A1815]">{rev.title}</h3>
                  <span className="inline-flex items-center gap-1 text-sm font-medium tabular-nums text-[#1A1815]">
                    <Star className="h-3.5 w-3.5 fill-[#D4AF37] text-[#D4AF37]" aria-hidden="true" />
                    {rev.rating}.0
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#5C564D]">{rev.comment}</p>
                <p className="mt-4 text-xs text-[#5C564D]">
                  {rev.authorName}
                  <span className="mx-2" aria-hidden="true">·</span>
                  {formatShortDate(rev.createdAt)}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
