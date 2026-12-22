import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorBanner, PageLoader } from '../components/StateBlocks.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { apiFetch } from '../lib/api/client.ts';
import type { NotificationItem } from '../lib/api/types.ts';
import { formatShortDate } from '../lib/format.ts';

export default function NotificationsPage() {
  usePageMeta('Updates — AUREA', 'Stay alerts, reservation holds, and loyalty point notifications.');
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<{ data: NotificationItem[]; unreadCount: number }>('/api/notifications'),
  });

  const markRead = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllRead = useMutation({
    mutationFn: () => apiFetch('/api/notifications/read-all', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (query.isLoading) return <PageLoader label="Loading updates..." />;
  const items = query.data?.data ?? [];
  const unread = query.data?.unreadCount ?? 0;

  return (
    <div className="mx-auto max-w-4xl px-6 py-14">
      <div className="mb-10 flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#8C6D14]">Inbox</p>
          <h1 className="mt-2 font-serif text-4xl text-[#1A1815]">Updates</h1>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={() => markAllRead.mutate()}
            className="border border-[#1A1815]/25 px-4 py-2 text-xs font-medium text-[#1A1815] hover:border-[#1A1815]"
          >
            Mark all read ({unread})
          </button>
        )}
      </div>

      {query.isError && <ErrorBanner message="Unable to load updates." onRetry={() => void query.refetch()} />}

      {!query.isError && items.length === 0 && (
        <EmptyState
          title="No updates right now"
          description="Reservation confirmations, hold reminders, and loyalty point awards will appear here."
        />
      )}

      <div className="divide-y divide-[#1A1815]/10 border-y border-[#1A1815]/10">
        {items.map((n) => (
          <article
            key={n.id}
            className={`flex flex-col justify-between gap-4 py-6 sm:flex-row sm:items-start ${
              n.isRead ? 'opacity-70' : ''
            }`}
          >
            <div>
              <p className="text-xs text-[#5C564D]">
                {n.isRead ? 'Read' : 'Unread'}
                <span className="mx-2" aria-hidden="true">·</span>
                {formatShortDate(n.createdAt)}
              </p>
              <h2 className="mt-1 font-serif text-xl text-[#1A1815]">{n.title}</h2>
              <p className="mt-1 text-sm text-[#5C564D]">{n.message}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {n.link && (
                <Link to={n.link} className="text-xs font-medium text-[#8C6D14] underline underline-offset-4">
                  View
                </Link>
              )}
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markRead.mutate(n.id)}
                  className="text-xs text-[#5C564D] hover:text-[#1A1815]"
                >
                  Mark read
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
