import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { HotelCard } from '../components/HotelCard.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { SearchBar } from '../components/SearchBar.tsx';
import { EmptyState, ErrorBanner, LoadingGrid } from '../components/StateBlocks.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import {
  useHotelsQuery,
  useToggleWishlistMutation,
  useWishlistQuery,
} from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';

export default function HomePage() {
  usePageMeta(
    'AUREA — Curated Luxury Sanctuaries',
    'Discover architectural palaces, cliffside villas, alpine retreats, and private island reserves curated by AUREA.',
  );
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useHotelsQuery({ sort: 'rating', limit: 6 });
  const wishlistQuery = useWishlistQuery();
  const toggleWishlist = useToggleWishlistMutation();

  const savedIds = new Set((wishlistQuery.data?.data ?? []).map((w) => w.hotelId));
  const featuredHotels = (data?.data ?? []).slice(0, 3);
  const secondaryHotels = (data?.data ?? []).slice(3, 6);

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#1A1815]">
        <div className="relative min-h-[72vh] w-full">
          <SafeImage
            src="/images/lake-como-1600.webp"
            alt="Palazzo Aurelia overlooking Lake Como at golden hour"
            width={1600}
            height={900}
            eager
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1A1815]/92 via-[#1A1815]/70 to-[#1A1815]/50 sm:via-[#1A1815]/58 sm:to-[#1A1815]/28" />

          <div className="relative mx-auto flex min-h-[72vh] max-w-6xl flex-col justify-end px-6 pb-12 pt-28">
            <div className="max-w-2xl text-[#F8F6F2]">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#F2DC88]">
                Curated Global Collection
              </p>
              <h1 className="mt-3 font-serif text-4xl leading-[1.1] md:text-6xl">
                Quiet sanctuaries shaped by place and light.
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#F8F6F2]/85 md:text-base">
                Stay in architectural palaces, cliffside villas, and private island reserves
                selected for timeless hospitality.
              </p>
            </div>

            <div className="mt-8">
              <SearchBar />
            </div>
          </div>
        </div>
      </section>

      {/* Featured Collection */}
      <section className="mx-auto max-w-6xl px-6 py-20" aria-labelledby="featured-heading">
        <div className="mb-12 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium text-[#8C6D14]">Featured Sanctuaries</p>
            <h2 id="featured-heading" className="mt-2 font-serif text-3xl text-[#1A1815] md:text-4xl">
              Destinations defined by calm
            </h2>
          </div>
          <Link
            to="/hotels"
            className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-[#1A1815] underline decoration-[#D4AF37] underline-offset-8 transition-colors hover:text-[#8C6D14]"
          >
            Explore all sanctuaries
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {isLoading && <LoadingGrid count={3} />}
        {isError && <ErrorBanner message="Unable to load featured sanctuaries." onRetry={() => void refetch()} />}
        {!isLoading && !isError && featuredHotels.length === 0 && (
          <EmptyState
            title="Collection is being prepared"
            description="New architectural sanctuaries will appear here shortly."
          />
        )}
        {!isLoading && !isError && featuredHotels.length > 0 && (
          <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {featuredHotels.map((hotel) => (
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

      {/* Editorial Story Split */}
      <section className="border-y border-[#1A1815]/10 bg-[#EFECE6]/55">
        <div className="mx-auto grid max-w-6xl items-stretch gap-12 px-6 py-20 lg:grid-cols-2">
          <div className="overflow-hidden bg-[#EFECE6]">
            <SafeImage
              src="/images/kyoto-1600.webp"
              alt="Hinoki cypress pavilion and moss courtyard at Kanso Pavilion in Kyoto"
              width={960}
              height={720}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex flex-col justify-center">
            <p className="text-xs font-medium text-[#8C6D14]">The AUREA Standard</p>
            <h2 className="mt-3 font-serif text-3xl leading-tight text-[#1A1815] md:text-4xl">
              Every stay priced transparently, held securely, and rewarded thoughtfully.
            </h2>
            <p className="mt-5 max-w-prose text-sm leading-relaxed text-[#5C564D] md:text-base">
              Real-time suite availability prevents double bookings, itemized server-verified quotes
              reveal every tax and fee upfront, and completed stays earn AUREA Loyalty Points toward
              Gold and Platinum privileges.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-[#1A1815]/10 pt-6">
              <div>
                <p className="font-serif text-3xl tabular-nums text-[#1A1815]">36</p>
                <p className="mt-1 text-xs text-[#5C564D]">Curated estates</p>
              </div>
              <div>
                <p className="font-serif text-3xl tabular-nums text-[#1A1815]">18</p>
                <p className="mt-1 text-xs text-[#5C564D]">Global destinations</p>
              </div>
              <div>
                <p className="font-serif text-3xl tabular-nums text-[#1A1815]">6</p>
                <p className="mt-1 text-xs text-[#5C564D]">Distinct regions</p>
              </div>
            </div>
            <div className="mt-8">
              <Link
                to="/destinations"
                className="inline-flex items-center gap-2 text-sm font-medium text-[#1A1815] underline decoration-[#D4AF37] underline-offset-8 transition-colors hover:text-[#8C6D14]"
              >
                Explore destination guides &amp; map
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Secondary Collection */}
      {secondaryHotels.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 py-20" aria-labelledby="more-heading">
          <h2 id="more-heading" className="mb-10 font-serif text-3xl text-[#1A1815]">
            More from the portfolio
          </h2>
          <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {secondaryHotels.map((hotel) => (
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
        </section>
      )}
    </div>
  );
}
