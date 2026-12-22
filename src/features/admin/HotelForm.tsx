import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ErrorBanner } from '../../components/StateBlocks.tsx';
import { apiFetch, ApiClientError } from '../../lib/api/client.ts';
import type { HotelSummary } from '../../lib/api/types.ts';

const hotelFormSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers, and hyphens.'),
  name: z.string().trim().min(2, 'Name is required.'),
  destination: z.string().trim().min(2, 'Destination is required.'),
  city: z.string().trim().min(2, 'City is required.'),
  country: z.string().trim().min(2, 'Country is required.'),
  address: z.string().trim().min(4, 'Address is required.'),
  category: z.enum(['palace', 'resort', 'boutique', 'villa', 'alpine']),
  description: z.string().trim().min(10, 'Add at least 10 characters.'),
  heroImage: z.string().trim().min(1, 'Image path or URL is required.'),
  minPriceDollars: z.number().int().positive('Enter a positive nightly rate.'),
  featured: z.boolean(),
});

type HotelFormValues = z.infer<typeof hotelFormSchema>;

export function HotelForm({
  editing,
  onClose,
}: {
  editing: HotelSummary | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const { register, handleSubmit, formState: { errors } } = useForm<HotelFormValues>({
    resolver: zodResolver(hotelFormSchema),
    defaultValues: editing
      ? {
          slug: editing.slug,
          name: editing.name,
          destination: editing.destination,
          city: editing.city,
          country: editing.country,
          address: `${editing.city}, ${editing.country}`,
          category: editing.category,
          description: editing.description,
          heroImage: editing.heroImage,
          minPriceDollars: Math.round(editing.minPriceCents / 100),
          featured: editing.featured,
        }
      : {
          slug: '',
          name: '',
          destination: '',
          city: '',
          country: '',
          address: '',
          category: 'boutique',
          description: '',
          heroImage: '/images/lake-como-1600.webp',
          minPriceDollars: 750,
          featured: false,
        },
  });

  const saveMutation = useMutation({
    mutationFn: (values: HotelFormValues) => {
      const payload = {
        slug: values.slug,
        name: values.name,
        destination: values.destination,
        city: values.city,
        country: values.country,
        address: values.address,
        category: values.category,
        description: values.description,
        heroImage: values.heroImage,
        minPriceCents: values.minPriceDollars * 100,
        featured: values.featured,
      };
      if (editing) {
        return apiFetch(`/api/admin/hotels/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/admin/hotels', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hotels'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
      onClose();
    },
    onError: (err) => {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to save hotel.');
    },
  });

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setServerError(null);
        saveMutation.mutate(v);
      })}
      className="mt-6 space-y-4 border border-[#1A1815]/15 bg-[#EFECE6]/55 p-6"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-serif text-xl text-[#1A1815]">
          {editing ? `Edit ${editing.name}` : 'Add sanctuary'}
        </h3>
        <button type="button" onClick={onClose} className="text-xs text-[#5C564D] hover:text-[#1A1815]">
          Close
        </button>
      </div>

      {serverError && <ErrorBanner message={serverError} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="h-name" className="block text-xs text-[#5C564D]">Name</label>
          <input id="h-name" {...register('name')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
          {errors.name && <p className="mt-1 text-[11px] text-[#9A3412]">{errors.name.message}</p>}
        </div>
        <div>
          <label htmlFor="h-slug" className="block text-xs text-[#5C564D]">Slug</label>
          <input id="h-slug" {...register('slug')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
          {errors.slug && <p className="mt-1 text-[11px] text-[#9A3412]">{errors.slug.message}</p>}
        </div>
        <div>
          <label htmlFor="h-cat" className="block text-xs text-[#5C564D]">Category</label>
          <select id="h-cat" {...register('category')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs">
            <option value="palace">Palace</option>
            <option value="resort">Resort</option>
            <option value="boutique">Boutique</option>
            <option value="villa">Villa</option>
            <option value="alpine">Alpine</option>
          </select>
        </div>
        <div>
          <label htmlFor="h-dest" className="block text-xs text-[#5C564D]">Destination</label>
          <input id="h-dest" {...register('destination')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
        </div>
        <div>
          <label htmlFor="h-city" className="block text-xs text-[#5C564D]">City</label>
          <input id="h-city" {...register('city')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
        </div>
        <div>
          <label htmlFor="h-country" className="block text-xs text-[#5C564D]">Country</label>
          <input id="h-country" {...register('country')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
        </div>
        <div>
          <label htmlFor="h-addr" className="block text-xs text-[#5C564D]">Address</label>
          <input id="h-addr" {...register('address')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
        </div>
        <div>
          <label htmlFor="h-price" className="block text-xs text-[#5C564D]">Starting price (USD/night)</label>
          <input id="h-price" type="number" {...register('minPriceDollars', { valueAsNumber: true })} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs tabular-nums" />
        </div>
        <div>
          <label htmlFor="h-img" className="block text-xs text-[#5C564D]">Hero image URL / path</label>
          <input id="h-img" {...register('heroImage')} className="mt-1 w-full border border-[#1A1815]/20 bg-white px-3 py-2 text-xs" />
        </div>
      </div>

      <div>
        <label htmlFor="h-desc" className="block text-xs text-[#5C564D]">Description</label>
        <textarea id="h-desc" rows={2} {...register('description')} className="mt-1 w-full border border-[#1A1815]/20 bg-white p-2.5 text-xs" />
        {errors.description && <p className="mt-1 text-[11px] text-[#9A3412]">{errors.description.message}</p>}
      </div>

      <div className="flex items-center justify-between pt-2">
        <label className="inline-flex items-center gap-2 text-xs text-[#1A1815]">
          <input type="checkbox" {...register('featured')} />
          Featured property
        </label>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="border border-[#1A1815]/25 px-4 py-2 text-xs">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="bg-[#1A1815] px-5 py-2 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14] disabled:opacity-50"
          >
            {saveMutation.isPending ? 'Saving...' : 'Save sanctuary'}
          </button>
        </div>
      </div>
    </form>
  );
}
