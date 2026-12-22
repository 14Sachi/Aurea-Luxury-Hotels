import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { apiFetch, ApiClientError } from '../lib/api/client.ts';
import type { AuthUser, LoyaltyEntry } from '../lib/api/types.ts';
import { formatShortDate } from '../lib/format.ts';

const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z.string().trim().max(40).optional(),
});

type ProfileValues = z.infer<typeof profileSchema>;

export default function ProfilePage() {
  usePageMeta('Profile & Loyalty — AUREA', 'Manage your guest profile and track your AUREA Loyalty Points.');
  const { refreshUser } = useAuth();
  const qc = useQueryClient();
  const [savedNotice, setSavedNotice] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ profile: AuthUser }>('/api/profile'),
  });

  const loyaltyQuery = useQuery({
    queryKey: ['loyalty'],
    queryFn: () => apiFetch<{ points: number; tier: string; ledger: LoyaltyEntry[] }>('/api/profile/loyalty'),
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
  });

  useEffect(() => {
    if (profileQuery.data?.profile) {
      reset({
        fullName: profileQuery.data.profile.fullName,
        phone: profileQuery.data.profile.phone ?? '',
      });
    }
  }, [profileQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: (values: ProfileValues) =>
      apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: values.fullName, phone: values.phone || null }),
      }),
    onSuccess: async () => {
      setSavedNotice(true);
      setServerError(null);
      void qc.invalidateQueries({ queryKey: ['profile'] });
      await refreshUser();
    },
    onError: (err) => {
      setSavedNotice(false);
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to save profile.');
    },
  });

  if (profileQuery.isLoading) return <PageLoader label="Loading your profile..." />;
  const profile = profileQuery.data?.profile;
  if (!profile) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-14">
        <ErrorBanner message="Could not load profile details." onRetry={() => void profileQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <header className="mb-10">
        <p className="text-xs font-medium text-[#8C6D14]">Member Profile</p>
        <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">{profile.fullName}</h1>
        <p className="mt-1 text-sm text-[#5C564D]">{profile.email}</p>
      </header>

      <div className="grid gap-12 lg:grid-cols-[1fr_1fr]">
        <section className="border border-[#1A1815]/10 bg-white/60 p-7">
          <h2 className="font-serif text-2xl text-[#1A1815]">Personal details</h2>
          {serverError && <div className="mt-4"><ErrorBanner message={serverError} /></div>}
          {savedNotice && <p className="mt-4 text-xs font-medium text-[#8C6D14]">Profile updated.</p>}

          <form onSubmit={handleSubmit((v) => updateMutation.mutate(v))} className="mt-6 space-y-5">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-[#5C564D]">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                {...register('fullName')}
                className="mt-1.5 w-full border border-[#1A1815]/20 bg-white px-3.5 py-2.5 text-sm"
              />
              {errors.fullName && <p className="mt-1 text-xs text-[#9A3412]">{errors.fullName.message}</p>}
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-medium text-[#5C564D]">
                Telephone
              </label>
              <input
                id="profile-phone"
                type="tel"
                {...register('phone')}
                className="mt-1.5 w-full border border-[#1A1815]/20 bg-white px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="bg-[#1A1815] px-6 py-2.5 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14] disabled:opacity-50"
            >
              {updateMutation.isPending ? 'Saving...' : 'Save changes'}
            </button>
          </form>
        </section>

        <section className="border border-[#1A1815]/10 bg-[#EFECE6]/55 p-7">
          <h2 className="font-serif text-2xl text-[#1A1815]">AUREA Loyalty</h2>
          <div className="mt-5 grid grid-cols-2 gap-6 border-b border-[#1A1815]/10 pb-6">
            <div>
              <p className="text-xs text-[#5C564D]">Current tier</p>
              <p className="mt-1 font-serif text-3xl capitalize text-[#8C6D14]">{profile.loyaltyTier}</p>
            </div>
            <div>
              <p className="text-xs text-[#5C564D]">Points balance</p>
              <p className="mt-1 font-serif text-3xl tabular-nums text-[#1A1815]">
                {profile.loyaltyPoints.toLocaleString()}
              </p>
            </div>
          </div>

          <h3 className="mt-6 text-xs font-medium text-[#5C564D]">Points ledger</h3>
          {(loyaltyQuery.data?.ledger ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-[#5C564D]">
              Complete a stay to earn 2 points per dollar spent. Gold begins at 1,500 pts and Platinum at 5,000 pts.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#1A1815]/10 text-sm">
              {loyaltyQuery.data!.ledger.map((entry) => (
                <li key={entry.id} className="flex justify-between gap-4 py-3">
                  <div>
                    <p className="text-[#1A1815]">{entry.reason}</p>
                    <p className="text-xs text-[#5C564D]">{formatShortDate(entry.createdAt)}</p>
                  </div>
                  <span className="font-medium tabular-nums text-[#8C6D14]">+{entry.points}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
