import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { SafeImage } from '../components/SafeImage.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { ApiClientError } from '../lib/api/client.ts';

const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

type SignupValues = z.infer<typeof signupSchema>;

export default function SignupPage() {
  usePageMeta('Create Account — AUREA', 'Join AUREA to reserve curated luxury sanctuaries and earn loyalty rewards.');
  const { signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/hotels';
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) });

  const onSubmit = async (values: SignupValues) => {
    setServerError(null);
    try {
      await signup(values.fullName, values.email, values.password);
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to create account.');
    }
  };

  return (
    <div className="mx-auto grid min-h-[78vh] max-w-6xl items-stretch lg:grid-cols-2">
      <div className="hidden overflow-hidden bg-[#EFECE6] lg:block">
        <SafeImage
          src="/images/maldives-1600.webp"
          alt="Overwater villa overlooking turquoise lagoon at Serena Atoll Reserve"
          width={960}
          height={1080}
          eager
          className="h-full w-full object-cover"
        />
      </div>
      <div className="flex flex-col justify-center px-6 py-16 md:px-14">
        <p className="text-xs font-medium text-[#8C6D14]">Membership</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">Create your account</h1>
        <p className="mt-2 text-sm text-[#5C564D]">
          Enjoy member savings, wishlists, and 2× points on every completed stay.
        </p>

        {serverError && (
          <div role="alert" className="mt-6 border border-[#8C6D14]/40 bg-[#EFECE6] px-4 py-3 text-sm text-[#1A1815]">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5">
          <div>
            <label htmlFor="signup-name" className="block text-xs font-medium text-[#5C564D]">
              Full name
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              {...register('fullName')}
              aria-invalid={Boolean(errors.fullName)}
              className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3.5 py-2.5 text-sm text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
            />
            {errors.fullName && <p className="mt-1 text-xs text-[#9A3412]">{errors.fullName.message}</p>}
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-xs font-medium text-[#5C564D]">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              aria-invalid={Boolean(errors.email)}
              className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3.5 py-2.5 text-sm text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
            />
            {errors.email && <p className="mt-1 text-xs text-[#9A3412]">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-xs font-medium text-[#5C564D]">
              Password
            </label>
            <input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              {...register('password')}
              aria-invalid={Boolean(errors.password)}
              className="mt-1.5 w-full border border-[#1A1815]/20 bg-white/70 px-3.5 py-2.5 text-sm text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
            />
            {errors.password && <p className="mt-1 text-xs text-[#9A3412]">{errors.password.message}</p>}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-[#1A1815] px-5 py-3 text-sm font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14] disabled:opacity-50"
          >
            {isSubmitting ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="mt-8 text-center text-sm text-[#5C564D]">
          Already a member?{' '}
          <Link to="/login" state={{ from }} className="font-medium text-[#8C6D14] underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
