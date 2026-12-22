import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { SafeImage } from '../components/SafeImage.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { ApiClientError } from '../lib/api/client.ts';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Please enter your password.'),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  usePageMeta('Sign in — AUREA', 'Sign in to manage your luxury reservations, wishlist, and loyalty points.');
  const { login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/trips';
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/config', { credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<{ demoLoginEnabled?: boolean }>) : null))
      .then((data) => {
        if (active && data?.demoLoginEnabled) setDemoEnabled(true);
      })
      .catch(() => {
        // Leave demo login hidden when config endpoint is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to sign in.');
    }
  };

  const handleDemoLogin = async () => {
    setServerError(null);
    setDemoSubmitting(true);
    try {
      await demoLogin();
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Demo guest sign-in is unavailable.');
    } finally {
      setDemoSubmitting(false);
    }
  };

  return (
    <div className="mx-auto grid min-h-[78vh] max-w-6xl items-stretch lg:grid-cols-2">
      <div className="hidden overflow-hidden bg-[#EFECE6] lg:block">
        <SafeImage
          src="/images/paris-1600.webp"
          alt="Sunlit suite opening onto a courtyard garden at Maison Vermeil, Paris"
          width={960}
          height={1080}
          eager
          className="h-full w-full object-cover"
        />
      </div>
      <div className="flex flex-col justify-center px-6 py-16 md:px-14">
        <p className="text-xs font-medium text-[#8C6D14]">Welcome back</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">Sign in to AUREA</h1>
        <p className="mt-2 text-sm text-[#5C564D]">
          Access your itineraries, saved sanctuaries, and loyalty balance.
        </p>

        {serverError && (
          <div role="alert" className="mt-6 border border-[#8C6D14]/40 bg-[#EFECE6] px-4 py-3 text-sm text-[#1A1815]">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-[#5C564D]">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              aria-invalid={Boolean(errors.email)}
              className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3.5 py-2.5 text-sm text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
            />
            {errors.email && <p className="mt-1 text-xs text-[#9A3412]">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-[#5C564D]">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
              aria-invalid={Boolean(errors.password)}
              className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3.5 py-2.5 text-sm text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
            />
            {errors.password && <p className="mt-1 text-xs text-[#9A3412]">{errors.password.message}</p>}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || demoSubmitting}
            className="w-full bg-[#1A1815] px-5 py-3 text-sm font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14] disabled:opacity-50"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        {demoEnabled && (
          <div className="mt-5 border-t border-[#1A1815]/10 pt-5">
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={demoSubmitting || isSubmitting}
              className="w-full border border-[#1A1815]/25 bg-transparent px-5 py-2.5 text-sm font-medium text-[#1A1815] transition-colors hover:border-[#8C6D14] hover:text-[#8C6D14] disabled:opacity-50"
            >
              {demoSubmitting ? 'Starting demo session...' : 'Continue as demo guest'}
            </button>
            <p className="mt-2 text-center text-xs text-[#5C564D]">
              Standard guest access only — no admin permissions.
            </p>
          </div>
        )}

        <p className="mt-8 text-center text-sm text-[#5C564D]">
          New to AUREA?{' '}
          <Link to="/signup" state={{ from }} className="font-medium text-[#8C6D14] underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
