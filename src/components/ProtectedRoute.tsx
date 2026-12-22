import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { EmptyState, PageLoader } from './StateBlocks.tsx';

export function ProtectedRoute({
  children,
  requireAdmin = false,
}: {
  children: ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader label="Verifying your session..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  if (requireAdmin && user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-3xl px-6 py-24">
        <EmptyState
          title="Administrator access required"
          description="This console is restricted to authorized AUREA estate administrators."
        />
      </div>
    );
  }

  return <>{children}</>;
}
