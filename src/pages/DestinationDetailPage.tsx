import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, MapPin } from 'lucide-react';
import { DestinationsMap } from '../components/DestinationsMap.tsx';
import { HotelCard } from '../components/HotelCard.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { EmptyState, ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { useDestinationDetailQuery } from '../features/destinations/api.ts';
import { useToggleWishlistMutation, useWishlistQuery } from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';

export default function DestinationDetailPage() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useDestinationDetailQuery(slug);
  const wishlistQuery = useWishlistQuery();
  const toggleWishlist = useToggleWishlistMutation();

  const destination = data?.destination;
  const hotels = data?.hotels ?? [];
  const savedIds = new Set((wishlistQuery.data?.data ?? []).map((w) => w.hotelId));

  usePageMeta(
    destination ? `${destination.name}, ${destination.country} — AUREA` : 'Destination — AUREA',
    destination?.description ?? 'Explore curated luxury stays in this destination.',
    destination
      ? {
          image: destination.heroImage,
          canonicalPath: `/destinations/${destination.slug}`,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'TouristDestination',
            name: destination.name,
            description: destination.description,
            image: destination.heroImage,
            geo: {
              '@type': 'GeoCoordinates',
              latitude: destination.latitude,
              longitude: destination.longitude,
            },
            containedInPlace: {
              '@type': 'Country',
              name: destination.country,
            },
          },
        }
      : undefined,
  );

  if (isLoading) return <PageLoader label="Loading destination guide..." />;

  if (isError || !destination) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-20">
        {isError ? (
          <ErrorBanner message="Unable to load this destination." onRetry={() => void refetch()} />
        ) : (
          <EmptyState
            title="Destination not found"
            description="We could not locate the destination guide you requested."
            action={
              <Link
                to="/destinations"
                className="bg-[#1A1815] px-5 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
              >
                Browse all destinations
              </Link>
            }
          />
        )}
      </div>
    );
  }

  return (
    <div>
      {/* Full-bleed Hero */}
      <section className="relative overflow-hidden bg-[#1A1815]">
        <div className="relative min-h-[52vh] w-full">
          <SafeImage
            src={destination.heroImage}
            alt={`${destination.name}, ${destination.country}`}
            width={1600}
            height={900}
            eager
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1A1815]/90 via-[#1A1815]/50 to-[#1A1815]/25" />

          <div className="relative mx-auto flex min-h-[52vh] max-w-6xl flex-col justify-between px-6 pb-12 pt-10 text-[#F8F6F2]">
            <Link
              to="/destinations"
              className="inline-flex w-fit items-center gap-2 text-xs font-medium text-[#F8F6F2]/85 transition-colors hover:text-[#F2DC88]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All destinations
            </Link>

            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.18em] text-[#F2DC88]">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {destination.region.toLowerCase() === destination.country.toLowerCase()
                  ? destination.country
                  : `${destination.region} · ${destination.country}`}
              </p>
              <h1 className="mt-3 font-serif text-4xl leading-tight md:text-6xl">
                {destination.name}
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-[#F8F6F2]/85 md:text-base">
                {destination.description}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Content */}
      <div className="mx-auto max-w-6xl px-6 py-16">
        <div className="mb-14 grid gap-10 lg:grid-cols-5 lg:items-center">
          <div className="lg:col-span-2">
            <p className="text-xs font-medium text-[#8C6D14]">Coordinates</p>
            <h2 className="mt-2 font-serif text-3xl text-[#1A1815]">
              {destination.hotelCount}{' '}
              {destination.hotelCount === 1 ? 'curated sanctuary' : 'curated sanctuaries'}
            </h2>
            <p className="mt-3 text-sm tabular-nums text-[#5C564D]">
              {Math.abs(destination.latitude).toFixed(2)}°{' '}
              {destination.latitude >= 0 ? 'N' : 'S'},{' '}
              {Math.abs(destination.longitude).toFixed(2)}°{' '}
              {destination.longitude >= 0 ? 'E' : 'W'}
            </p>
            {destination.minPriceCents > 0 && (
              <p className="mt-1 text-sm tabular-nums text-[#5C564D]">
                Rates from ${Math.round(destination.minPriceCents / 100).toLocaleString()} / night
              </p>
            )}
            <Link
              to={`/hotels?destination=${encodeURIComponent(destination.slug)}`}
              className="mt-6 inline-flex items-center gap-2 text-xs font-medium text-[#1A1815] underline decoration-[#D4AF37] underline-offset-8 hover:text-[#8C6D14]"
            >
              Filter stays with live dates
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="lg:col-span-3">
            <DestinationsMap
              destinations={[destination]}
              heightClass="h-[280px]"
              singleZoom={10}
              ariaLabel={`Map centered on ${destination.name}, ${destination.country}`}
            />
          </div>
        </div>

        <section aria-labelledby="stays-heading">
          <h2 id="stays-heading" className="mb-8 font-serif text-3xl text-[#1A1815]">
            Where to stay in {destination.name}
          </h2>
          {hotels.length === 0 ? (
            <EmptyState
              title="No active sanctuaries yet"
              description="Check back soon for curated properties in this region."
            />
          ) : (
            <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
              {hotels.map((hotel) => (
                <HotelCard
                  key={hotel.id}
                  hotel={hotel}
                  saved={savedIds.has(hotel.id)}
                  onToggleWishlist={
                    user
                      ? (hotelId, nextSaved) => toggleWishlist.mutate({ hotelId, nextSaved })
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
