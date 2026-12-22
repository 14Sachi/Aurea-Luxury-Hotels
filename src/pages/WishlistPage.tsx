import { Link } from 'react-router-dom';
import { HotelCard } from '../components/HotelCard.tsx';
import { EmptyState, ErrorBanner, LoadingGrid } from '../components/StateBlocks.tsx';
import { useToggleWishlistMutation, useWishlistQuery } from '../features/hotels/api.ts';
import { usePageMeta } from '../hooks/usePageMeta.ts';

export default function WishlistPage() {
  usePageMeta('Wishlist — AUREA', 'Your saved luxury sanctuaries.');
  const { data, isLoading, isError, refetch } = useWishlistQuery();
  const toggleWishlist = useToggleWishlistMutation();
  const items = data?.data ?? [];

  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <header className="mb-10">
        <p className="text-xs font-medium text-[#8C6D14]">Saved Sanctuaries</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">Wishlist</h1>
      </header>

      {isLoading && <LoadingGrid count={3} />}
      {isError && <ErrorBanner message="Unable to load your saved sanctuaries." onRetry={() => void refetch()} />}
      {!isLoading && !isError && items.length === 0 && (
        <EmptyState
          title="Your wishlist is empty"
          description="Save estates you love while exploring the collection to compare dates and rates later."
          action={
            <Link to="/hotels" className="bg-[#1A1815] px-6 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]">
              Browse collection
            </Link>
          }
        />
      )}

      {!isLoading && !isError && items.length > 0 && (
        <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <HotelCard
              key={item.hotelId}
              hotel={{
                id: item.hotelId,
                slug: item.slug,
                name: item.name,
                destination: item.destination,
                country: item.country,
                city: item.destination,
                category: item.category,
                description: `Saved sanctuary in ${item.destination}, ${item.country}.`,
                heroImage: item.heroImage,
                amenities: [],
                rating: item.rating,
                reviewCount: item.reviewCount,
                minPriceCents: item.minPriceCents,
                featured: false,
              }}
              saved
              onToggleWishlist={(hotelId, nextSaved) => toggleWishlist.mutate({ hotelId, nextSaved })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
