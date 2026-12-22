import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Map as MapIcon, LayoutGrid } from 'lucide-react';
import { DestinationsMap } from '../components/DestinationsMap.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { EmptyState, ErrorBanner, LoadingGrid } from '../components/StateBlocks.tsx';
import { useDestinationsQuery } from '../features/destinations/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';

export default function DestinationsPage() {
  usePageMeta(
    'Destinations — AUREA',
    'Explore 18 curated global destinations across six regions with interactive map discovery.',
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const [showMap, setShowMap] = useState(true);

  const region = searchParams.get('region') ?? '';
  const country = searchParams.get('country') ?? '';

  const updateParams = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (v) next.set(k, v);
      else next.delete(k);
    });
    setSearchParams(next);
  };

  const { data, isLoading, isError, refetch } = useDestinationsQuery({ region, country });

  const destinations = data?.data ?? [];
  const regions = data?.facets.regions ?? [];
  const countries = data?.facets.countries ?? [];

  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <header className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium tracking-[0.14em] text-[#8C6D14]">Global Atlas</p>
          <h1 className="mt-2 font-serif text-4xl text-[#1A1815] md:text-5xl">
            Destinations shaped by geography
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#5C564D]">
            Thirty-six architectural sanctuaries across eighteen destinations in Europe, India,
            Asia, the Indian Ocean, Africa, and the Americas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowMap((prev) => !prev)}
          aria-pressed={showMap}
          className="inline-flex shrink-0 items-center gap-2 self-start border border-[#1A1815]/25 bg-white/70 px-4 py-2.5 text-xs font-medium text-[#1A1815] transition-colors hover:border-[#1A1815] hover:bg-[#1A1815] hover:text-[#F8F6F2] md:self-auto"
        >
          {showMap ? (
            <>
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Hide map
            </>
          ) : (
            <>
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Show map
            </>
          )}
        </button>
      </header>

      {/* Region & country filter bar */}
      <div className="flex flex-col gap-5 border-b border-[#1A1815]/10 pb-6 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Filter destinations by region" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={!region}
            onClick={() => updateParams({ region: '', country: '' })}
            className={`whitespace-nowrap px-3.5 py-2 text-xs font-medium transition-colors ${
              !region
                ? 'bg-[#1A1815] text-[#F8F6F2]'
                : 'bg-[#EFECE6] text-[#5C564D] hover:text-[#1A1815]'
            }`}
          >
            All regions
          </button>
          {regions.map((r) => {
            const active = region.toLowerCase() === r.toLowerCase();
            return (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => updateParams({ region: r, country: '' })}
                className={`whitespace-nowrap px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#1A1815] text-[#F8F6F2]'
                    : 'bg-[#EFECE6] text-[#5C564D] hover:text-[#1A1815]'
                }`}
              >
                {r}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="dest-country-filter" className="text-xs text-[#5C564D]">
              Country
            </label>
            <select
              id="dest-country-filter"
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
          {(region || country) && (
            <button
              type="button"
              onClick={() => setSearchParams(new URLSearchParams())}
              className="text-xs font-medium text-[#8C6D14] underline underline-offset-4 hover:text-[#1A1815]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Interactive Leaflet Map */}
      {showMap && !isLoading && !isError && destinations.length > 0 && (
        <section className="mt-8" aria-label="Destination map">
          <DestinationsMap destinations={destinations} heightClass="h-[380px] md:h-[440px]" />
          <p className="mt-2 text-xs text-[#5C564D]">
            Select any marker to preview sanctuaries and open the destination guide.
          </p>
        </section>
      )}

      <div className="mb-6 mt-10 flex items-center justify-between text-xs text-[#5C564D]">
        <span className="tabular-nums">
          {!isLoading
            ? `${destinations.length} ${destinations.length === 1 ? 'destination' : 'destinations'}`
            : ''}
        </span>
      </div>

      {isLoading && <LoadingGrid count={6} />}
      {isError && (
        <ErrorBanner message="Could not load destinations." onRetry={() => void refetch()} />
      )}
      {!isLoading && !isError && destinations.length === 0 && (
        <EmptyState
          title="No destinations match your filters"
          description="Clear the active region or country selection to browse the full atlas."
          action={
            <button
              type="button"
              onClick={() => setSearchParams(new URLSearchParams())}
              className="bg-[#1A1815] px-5 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
            >
              Show all destinations
            </button>
          }
        />
      )}

      {!isLoading && !isError && destinations.length > 0 && (
        <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
          {destinations.map((dest) => (
            <article key={dest.id} className="group flex flex-col">
              <Link to={`/destinations/${dest.slug}`} className="block overflow-hidden bg-[#EFECE6]">
                <div className="aspect-[16/10] w-full overflow-hidden">
                  <SafeImage
                    src={dest.heroImage}
                    alt={`${dest.name}, ${dest.country}`}
                    width={800}
                    height={500}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
              </Link>
              <div className="mt-4 flex flex-1 flex-col">
                <div className="flex items-center justify-between gap-2 text-xs text-[#8C6D14]">
                  <span>
                    {dest.region.toLowerCase() === dest.country.toLowerCase()
                      ? dest.country
                      : `${dest.region} · ${dest.country}`}
                  </span>
                  <span className="tabular-nums text-[#5C564D]">
                    {dest.hotelCount} {dest.hotelCount === 1 ? 'stay' : 'stays'}
                  </span>
                </div>
                <Link to={`/destinations/${dest.slug}`}>
                  <h2 className="mt-1 font-serif text-2xl text-[#1A1815] transition-colors group-hover:text-[#8C6D14]">
                    {dest.name}
                  </h2>
                </Link>
                <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-[#5C564D]">
                  {dest.description}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-[#1A1815]/10 pt-3 text-xs">
                  <span className="tabular-nums text-[#5C564D]">
                    {dest.minPriceCents > 0
                      ? `From $${Math.round(dest.minPriceCents / 100).toLocaleString()} / night`
                      : 'Coming soon'}
                  </span>
                  <Link
                    to={`/destinations/${dest.slug}`}
                    className="inline-flex items-center gap-1 font-medium text-[#1A1815] hover:text-[#8C6D14]"
                  >
                    Explore
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
