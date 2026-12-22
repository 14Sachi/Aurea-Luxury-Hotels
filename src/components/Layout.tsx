import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext.tsx';

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap shrink-0 text-sm transition-colors ${
      isActive
        ? 'font-semibold text-[#1A1815] underline decoration-[#8C6D14] underline-offset-8'
        : 'text-[#5C564D] hover:text-[#1A1815]'
    }`;

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F6F2] text-[#1A1815]">
      <header className="sticky top-0 z-40 border-b border-[#1A1815]/10 bg-[#F8F6F2]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Single text wordmark */}
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 font-serif text-2xl tracking-[0.2em] text-[#1A1815]"
          >
            AUREA
          </Link>

          {/* Zone 2: Concise single-line nav links */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
            <NavLink to="/destinations" className={navClass}>
              Destinations
            </NavLink>
            <NavLink to="/hotels" className={navClass}>
              Collection
            </NavLink>
            <NavLink to="/trips" className={navClass}>
              Trips
            </NavLink>
            <NavLink to="/wishlist" className={navClass}>
              Wishlist
            </NavLink>
            <NavLink to="/notifications" className={navClass}>
              Updates
            </NavLink>
            {user?.role === 'admin' ? (
              <NavLink to="/admin" className={navClass}>
                Admin
              </NavLink>
            ) : (
              <NavLink to="/profile" className={navClass}>
                Profile
              </NavLink>
            )}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="hidden shrink-0 items-center md:flex">
            {user ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="whitespace-nowrap shrink-0 border border-[#1A1815]/25 px-4 py-2 text-xs font-medium text-[#1A1815] transition-colors hover:border-[#1A1815] hover:bg-[#1A1815] hover:text-[#F8F6F2]"
              >
                Sign out
              </button>
            ) : (
              <Link
                to="/login"
                className="whitespace-nowrap shrink-0 bg-[#1A1815] px-5 py-2 text-xs font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14]"
              >
                Sign in
              </Link>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="flex h-11 w-11 items-center justify-center text-[#1A1815] md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[#1A1815]/10 bg-[#F8F6F2] px-6 py-4 md:hidden"
          >
            <div className="flex flex-col gap-3">
              <Link to="/destinations" onClick={() => setMenuOpen(false)} className="py-2 text-sm text-[#1A1815]">
                Destinations
              </Link>
              <Link to="/hotels" onClick={() => setMenuOpen(false)} className="py-2 text-sm text-[#1A1815]">
                Collection
              </Link>
              <Link to="/trips" onClick={() => setMenuOpen(false)} className="py-2 text-sm text-[#1A1815]">
                Trips
              </Link>
              <Link to="/wishlist" onClick={() => setMenuOpen(false)} className="py-2 text-sm text-[#1A1815]">
                Wishlist
              </Link>
              <Link to="/notifications" onClick={() => setMenuOpen(false)} className="py-2 text-sm text-[#1A1815]">
                Updates
              </Link>
              <Link to="/profile" onClick={() => setMenuOpen(false)} className="py-2 text-sm text-[#1A1815]">
                Profile
              </Link>
              {user?.role === 'admin' && (
                <Link to="/admin" onClick={() => setMenuOpen(false)} className="py-2 text-sm font-medium text-[#8C6D14]">
                  Admin
                </Link>
              )}
              <div className="mt-2 border-t border-[#1A1815]/10 pt-3">
                {user ? (
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="w-full border border-[#1A1815] py-2.5 text-sm font-medium text-[#1A1815]"
                  >
                    Sign out
                  </button>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="block w-full bg-[#1A1815] py-2.5 text-center text-sm font-medium text-[#F8F6F2]"
                  >
                    Sign in
                  </Link>
                )}
              </div>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-24 border-t border-[#1A1815]/10 bg-[#EFECE6]/50">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
            <div>
              <p className="font-serif text-xl tracking-[0.2em] text-[#1A1815]">AUREA</p>
              <p className="mt-2 text-xs text-[#5C564D]">
                Curated architectural stays across Europe, India, Asia, the Indian Ocean, Africa, and the Americas.
              </p>
            </div>
            <div className="flex flex-wrap gap-6 text-xs text-[#5C564D]">
              <Link to="/destinations" className="hover:text-[#1A1815]">Destinations</Link>
              <Link to="/hotels" className="hover:text-[#1A1815]">Collection</Link>
              <Link to="/trips" className="hover:text-[#1A1815]">My Trips</Link>
              <Link to="/wishlist" className="hover:text-[#1A1815]">Wishlist</Link>
              <Link to="/profile" className="hover:text-[#1A1815]">Loyalty Program</Link>
            </div>
            <p className="text-xs text-[#5C564D]">© {new Date().getFullYear()} AUREA Hospitality</p>
          </div>
          <p className="mt-6 border-t border-[#1A1815]/10 pt-4 text-[11px] text-[#5C564D]">
            <strong className="font-semibold text-[#1A1815]">Demo data:</strong> Property listings,
            availability quotes, baseline ratings, and review counts are seeded synthetic data for
            portfolio demonstration.
          </p>
        </div>
      </footer>
    </div>
  );
}
