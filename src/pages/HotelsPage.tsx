import { useSearchParams } from 'react-router-dom';
import { HotelCard } from '../components/HotelCard.tsx';
import { SearchBar } from '../components/SearchBar.tsx';
import { EmptyState, ErrorBanner, LoadingGrid } from '../components/StateBlocks.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { useDestinationsQuery } from '../features/destinations/api.ts';
import {
  useHotelsQuery,
  useToggleWishlistMutation,
  useWishlistQuery,
} from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';

const AMENITIES = [
  'Infinity Pool',
  'Spa',
  'Private Onsen',
  'Private Boat Dock',
  'Wine Cellar',
  'Fireplace Lounge',
  'Michelin Dining',
  'Private Beach Club',
];

const CATEGORIES = [
  { value: '', label: 'All' },
  { value: 'palace', label: 'Palace' },
  { value: 'resort', label: 'Resort' },
  { value: 'boutique', label: 'Boutique' },
  { value: 'villa', label: 'Villa' },
  { value: 'alpine', label: 'Alpine' },
];

export default function HotelsPage() {
  usePageMeta(
    'The Collection — AUREA',
    'Search and filter luxury sanctuaries by destination, dates, category, price, and guest rating.',
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const destination = searchParams.get('destination') ?? '';
  const region = searchParams.get('region') ?? '';
  const country = searchParams.get('country') ?? '';
  const amenity = searchParams.get('amenity') ?? '';
  const checkIn = searchParams.get('checkIn') ?? '';
  const checkOut = searchParams.get('checkOut') ?? '';
  const guests = searchParams.get('guests') ?? '';
  const category = searchParams.get('category') ?? '';
  const minRating = searchParams.get('minRating') ?? '';
  const maxPrice = searchParams.get('maxPrice') ?? '';
  const sort = searchParams.get('sort') ?? 'rating';
  const page = Number.parseInt(searchParams.get('page') ?? '1', 10) || 1;

  const updateParams = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (v) next.set(k, v);
      else next.delete(k);
    });
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next);
  };

  const destinationsQuery = useDestinationsQuery();
  const regions = destinationsQuery.data?.facets.regions ?? [];
  const countries = destinationsQuery.data?.facets.countries ?? [];

  const { data, isLoading, isError, refetch } = useHotelsQuery({
    destination,
    region,
    country,
    amenity,
    checkIn,
    checkOut,
    guests,
    category,
    minRating,
    maxPrice,
    sort,
    page,
    limit: 9,
  });

  const wishlistQuery = useWishlistQuery();
  const toggleWishlist = useToggleWishlistMutation();
  const savedIds = new Set((wishlistQuery.data?.data ?? []).map((w) => w.hotelId));

  const forwardQuery = new URLSearchParams();
  if (checkIn) forwardQuery.set('checkIn', checkIn);
  if (checkOut) forwardQuery.set('checkOut', checkOut);
  if (guests) forwardQuery.set('guests', guests);
  const detailQueryString = forwardQuery.toString() ? `?${forwardQuery.toString()}` : '';

  const pagination = data?.pagination;

  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <header className="mb-10">
        <p className="text-xs font-medium text-[#8C6D14]">The Collection</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815] md:text-5xl">
          Sanctuaries across the globe
        </h1>
      </header>

      <SearchBar
        initialDestination={destination}
        initialCheckIn={checkIn || undefined}
        initialCheckOut={checkOut || undefined}
        initialGuests={guests ? Number(guests) : 2}
        onSubmitSearch={(p) =>
          updateParams({
            destination: p.destination,
            checkIn: p.checkIn,
            checkOut: p.checkOut,
            guests: String(p.guests),
          })
        }
      />

      {/* Filter Bar synced to URL query params */}
      <div className="mt-8 flex flex-col gap-5 border-b border-[#1A1815]/10 pb-6 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => {
            const active = category === cat.value;
            return (
              <button
                key={cat.value || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => updateParams({ category: cat.value })}
                className={`whitespace-nowrap px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#1A1815] text-[#F8F6F2]'
                    : 'bg-[#EFECE6] text-[#5C564D] hover:text-[#1A1815]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="filter-region" className="text-xs text-[#5C564D]">
              Region
            </label>
            <select
              id="filter-region"
              value={region}
              onChange={(e) => updateParams({ region: e.target.value, country: '' })}
              className="border-b border-[#1A1815]/25 bg-transparent py-1 text-xs text-[#1A1815]"
            >
              <option value="">All regions</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-country" className="text-xs text-[#5C564D]">
              Country
            </label>
            <select
              id="filter-country"
              value={country}
              onChange={(e) => updateParams({ country: e.target.value })}
              className="border-b border-[#1A1815]/25 bg-transparent py-1 text-xs text-[#1A1815]"
            >
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-amenity" className="text-xs text-[#5C564D]">
              Amenity
            </label>
            <select
              id="filter-amenity"
              value={amenity}
              onChange={(e) => updateParams({ amenity: e.target.value })}
              className="border-b border-[#1A1815]/25 bg-transparent py-1 text-xs text-[#1A1815]"
            >
              <option value="">Any</option>
              {AMENITIES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-max-price" className="text-xs text-[#5C564D]">
              Max nightly
            </label>
            <select
              id="filter-max-price"
              value={maxPrice}
              onChange={(e) => updateParams({ maxPrice: e.target.value })}
              className="border-b border-[#1A1815]/25 bg-transparent py-1 text-xs tabular-nums text-[#1A1815]"
            >
              <option value="">Any price</option>
              <option value="800">$800</option>
              <option value="1200">$1,200</option>
              <option value="1800">$1,800</option>
              <option value="2500">$2,500</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-rating" className="text-xs text-[#5C564D]">
              Min rating
            </label>
            <select
              id="filter-rating"
              value={minRating}
              onChange={(e) => updateParams({ minRating: e.target.value })}
              className="border-b border-[#1A1815]/25 bg-transparent py-1 text-xs tabular-nums text-[#1A1815]"
            >
              <option value="">Any</option>
              <option value="4.5">4.5+</option>
              <option value="4.8">4.8+</option>
              <option value="4.9">4.9+</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-sort" className="text-xs text-[#5C564D]">
              Sort
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className="border-b border-[#1A1815]/25 bg-transparent py-1 text-xs text-[#1A1815]"
            >
              <option value="rating">Highest rated</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
              <option value="name">Alphabetical</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mb-8 mt-5 flex items-center justify-between text-xs text-[#5C564D]">
        <span className="tabular-nums">
          {pagination ? `${pagination.total} ${pagination.total === 1 ? 'sanctuary' : 'sanctuaries'} found` : ''}
        </span>
        {(destination || region || country || amenity || category || maxPrice || minRating || checkIn) && (
          <button
            type="button"
            onClick={() => setSearchParams(new URLSearchParams())}
            className="font-medium text-[#8C6D14] underline underline-offset-4 hover:text-[#1A1815]"
          >
            Clear filters
          </button>
        )}
      </div>

      {isLoading && <LoadingGrid count={6} />}
      {isError && (
        <ErrorBanner message="Could not load sanctuaries. Please try again." onRetry={() => void refetch()} />
      )}
      {!isLoading && !isError && (data?.data.length ?? 0) === 0 && (
        <EmptyState
          title="No sanctuaries match those filters"
          description="Try widening your destination, dates, or maximum nightly rate."
          action={
            <button
              type="button"
              onClick={() => setSearchParams(new URLSearchParams())}
              className="bg-[#1A1815] px-5 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
            >
              Reset all filters
            </button>
          }
        />
      )}

      {!isLoading && !isError && (data?.data.length ?? 0) > 0 && (
        <>
          <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {data!.data.map((hotel) => (
              <HotelCard
                key={hotel.id}
                hotel={hotel}
                saved={savedIds.has(hotel.id)}
                searchQuery={detailQueryString}
                onToggleWishlist={
                  user
                    ? (hotelId, nextSaved) => toggleWishlist.mutate({ hotelId, nextSaved })
                    : undefined
                }
              />
            ))}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-14 flex items-center justify-center gap-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateParams({ page: String(page - 1) })}
                className="border border-[#1A1815]/25 px-4 py-2 text-xs font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs tabular-nums text-[#5C564D]">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => updateParams({ page: String(page + 1) })}
                className="border border-[#1A1815]/25 px-4 py-2 text-xs font-medium disabled:opacity-40"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
