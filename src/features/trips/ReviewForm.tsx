import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { apiFetch, ApiClientError } from '../../lib/api/client.ts';
import { ErrorBanner } from '../../components/StateBlocks.tsx';

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3, 'Add a brief headline (min 3 chars).').max(120),
  comment: z.string().trim().min(10, 'Share at least 10 characters about your stay.').max(1500),
});

type ReviewValues = z.infer<typeof reviewSchema>;

export function ReviewForm({
  bookingId,
  hotelName,
  onDone,
}: {
  bookingId: string;
  hotelName: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ReviewValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { rating: 5, title: '', comment: '' },
  });

  const submitMutation = useMutation({
    mutationFn: (values: ReviewValues) =>
      apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ bookingId, ...values }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['my-bookings'] });
      onDone();
    },
    onError: (err) => {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to submit review.');
    },
  });

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setServerError(null);
        submitMutation.mutate(v);
      })}
      className="mt-5 space-y-4 border-t border-[#1A1815]/10 pt-5"
      aria-label={`Review ${hotelName}`}
    >
      <h4 className="font-serif text-xl text-[#1A1815]">Share your impression of {hotelName}</h4>
      {serverError && <ErrorBanner message={serverError} />}

      <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
        <div>
          <label htmlFor={`rating-${bookingId}`} className="block text-xs font-medium text-[#5C564D]">
            Rating
          </label>
          <select
            id={`rating-${bookingId}`}
            {...register('rating', { valueAsNumber: true })}
            className="mt-1 w-full border border-[#1A1815]/20 bg-white/80 px-3 py-2 text-sm tabular-nums"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>{n} / 5</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`title-${bookingId}`} className="block text-xs font-medium text-[#5C564D]">
            Headline
          </label>
          <input
            id={`title-${bookingId}`}
            type="text"
            {...register('title')}
            className="mt-1 w-full border border-[#1A1815]/20 bg-white/80 px-3 py-2 text-sm"
          />
          {errors.title && <p className="mt-1 text-xs text-[#9A3412]">{errors.title.message}</p>}
        </div>
      </div>

      <div>
        <label htmlFor={`comment-${bookingId}`} className="block text-xs font-medium text-[#5C564D]">
          Your review
        </label>
        <textarea
          id={`comment-${bookingId}`}
          rows={3}
          {...register('comment')}
          className="mt-1 w-full border border-[#1A1815]/20 bg-white/80 p-3 text-sm"
        />
        {errors.comment && <p className="mt-1 text-xs text-[#9A3412]">{errors.comment.message}</p>}
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitMutation.isPending}
          className="bg-[#1A1815] px-5 py-2 text-xs font-medium text-[#F8F6F2] hover:bg-[#8C6D14] disabled:opacity-50"
        >
          {submitMutation.isPending ? 'Publishing...' : 'Publish review'}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="border border-[#1A1815]/25 px-4 py-2 text-xs font-medium text-[#1A1815]"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
