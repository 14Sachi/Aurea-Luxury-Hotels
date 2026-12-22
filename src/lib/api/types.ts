export type UserRole = 'guest' | 'admin';
export type LoyaltyTier = 'silver' | 'gold' | 'platinum';
export type HotelCategory = 'palace' | 'resort' | 'boutique' | 'villa' | 'alpine';
export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'expired';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole;
  loyaltyPoints: number;
  loyaltyTier: LoyaltyTier;
  createdAt?: string;
}

export interface DestinationSummary {
  id: number;
  slug: string;
  name: string;
  country: string;
  region: string;
  latitude: number;
  longitude: number;
  heroImage: string;
  description: string;
  hotelCount: number;
  minPriceCents: number;
}

export interface DestinationsResponse {
  data: DestinationSummary[];
  facets: {
    regions: string[];
    countries: string[];
  };
}

export interface HotelSummary {
  id: number;
  slug: string;
  name: string;
  destinationId?: number | null;
  destinationSlug?: string | null;
  region?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  destination: string;
  country: string;
  city: string;
  category: HotelCategory;
  description: string;
  heroImage: string;
  amenities: string[];
  rating: number;
  reviewCount: number;
  minPriceCents: number;
  featured: boolean;
}

export interface HotelDetail extends HotelSummary {
  address: string;
  galleryImages: string[];
  seedRating: number;
  seedReviewCount: number;
}

export interface Room {
  id: number;
  hotelId: number;
  name: string;
  description: string;
  roomType: string;
  maxGuests: number;
  sizeSqm: number;
  bedConfig: string;
  pricePerNightCents: number;
  amenities: string[];
  imageUrl: string;
}

export interface ReviewItem {
  id: number;
  rating: number;
  title: string;
  comment: string;
  createdAt: string;
  authorName: string;
}

export interface PriceQuote {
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

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BookingSummary {
  id: string;
  reference: string;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  guests: number;
  subtotalCents: number;
  promoCode: string | null;
  discountCents: number;
  taxCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  expiresAt: string | null;
  createdAt: string;
  hotelId: number;
  hotelName: string;
  hotelDestination: string;
  hotelImage: string;
  roomId: number;
  roomName: string;
  reviewId: number | null;
  canReview: boolean;
}

export interface BookingDetail {
  id: string;
  reference: string;
  userId: number;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  guests: number;
  subtotalCents: number;
  promoCode: string | null;
  discountCents: number;
  taxCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: string;
  specialRequests: string | null;
  expiresAt: string | null;
  createdAt: string;
  hotelId: number;
  hotelName: string;
  hotelDestination: string;
  hotelCity: string;
  hotelCountry: string;
  hotelImage: string;
  roomId: number;
  roomName: string;
  roomImage: string;
}

export interface WishlistItem {
  id: number;
  hotelId: number;
  slug: string;
  name: string;
  destination: string;
  country: string;
  category: HotelCategory;
  heroImage: string;
  rating: number;
  reviewCount: number;
  minPriceCents: number;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: 'booking' | 'payment' | 'loyalty' | 'review' | 'system';
  isRead: boolean;
  link: string | null;
  createdAt: string;
}

export interface LoyaltyEntry {
  id: number;
  bookingId: string | null;
  points: number;
  reason: string;
  createdAt: string;
}

export interface AdminStatsResponse {
  kpis: {
    totalBookings: number;
    confirmedRevenueCents: number;
    activeStays: number;
    completedStays: number;
    pendingHolds: number;
    totalHotels: number;
    avgRating: number;
    totalUsers: number;
  };
  revenueByHotel: Array<{
    hotelId: number;
    hotelName: string;
    revenueCents: number;
    bookingsCount: number;
  }>;
}

export interface AdminBookingRow {
  id: string;
  reference: string;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  guests: number;
  totalCents: number;
  currency: string;
  createdAt: string;
  hotelName: string;
  roomName: string;
  guestName: string;
  guestEmail: string;
}
