import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { EmptyState, PageLoader } from './components/StateBlocks.tsx';
import { AuthProvider } from './features/auth/AuthContext.tsx';

const HomePage = lazy(() => import('./pages/HomePage.tsx'));
const DestinationsPage = lazy(() => import('./pages/DestinationsPage.tsx'));
const DestinationDetailPage = lazy(() => import('./pages/DestinationDetailPage.tsx'));
const HotelsPage = lazy(() => import('./pages/HotelsPage.tsx'));
const HotelDetailPage = lazy(() => import('./pages/HotelDetailPage.tsx'));
const BookingPage = lazy(() => import('./pages/BookingPage.tsx'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.tsx'));
const TripsPage = lazy(() => import('./pages/TripsPage.tsx'));
const WishlistPage = lazy(() => import('./pages/WishlistPage.tsx'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage.tsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.tsx'));
const AdminPage = lazy(() => import('./pages/AdminPage.tsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.tsx'));
const SignupPage = lazy(() => import('./pages/SignupPage.tsx'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Layout>
            <Suspense fallback={<PageLoader label="Loading page..." />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/destinations" element={<DestinationsPage />} />
                <Route path="/destinations/:slug" element={<DestinationDetailPage />} />
                <Route path="/hotels" element={<HotelsPage />} />
                <Route path="/hotels/:id" element={<HotelDetailPage />} />
                <Route path="/book/:hotelId/:roomId" element={<BookingPage />} />
                <Route
                  path="/checkout/:bookingId"
                  element={
                    <ProtectedRoute>
                      <CheckoutPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/trips"
                  element={
                    <ProtectedRoute>
                      <TripsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/wishlist"
                  element={
                    <ProtectedRoute>
                      <WishlistPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/notifications"
                  element={
                    <ProtectedRoute>
                      <NotificationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <ProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute requireAdmin>
                      <AdminPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route
                  path="*"
                  element={
                    <div className="mx-auto max-w-3xl px-6 py-24">
                      <EmptyState
                        title="Page not found"
                        description="The destination you requested does not exist."
                        action={
                          <Link
                            to="/"
                            className="bg-[#1A1815] px-6 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14]"
                          >
                            Return home
                          </Link>
                        }
                      />
                    </div>
                  }
                />
              </Routes>
            </Suspense>
          </Layout>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
