import type { ReactNode } from 'react';

export function LoadingGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading sanctuaries">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-[4/3] w-full bg-[#EFECE6]" />
          <div className="mt-4 h-5 w-2/3 bg-[#EFECE6]" />
          <div className="mt-2 h-4 w-1/2 bg-[#EFECE6]" />
          <div className="mt-4 h-3 w-full bg-[#EFECE6]" />
        </div>
      ))}
    </div>
  );
}

export function PageLoader({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-6xl items-center justify-center px-6 py-20" role="status">
      <div className="text-center">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-[#D4AF37]/30 border-t-[#8C6D14]" />
        <p className="text-sm text-[#5C564D]">{label}</p>
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 border border-[#8C6D14]/35 bg-[#EFECE6] px-6 py-5 sm:flex-row sm:items-center"
    >
      <p className="text-sm text-[#1A1815]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 whitespace-nowrap border border-[#1A1815] px-4 py-2 text-xs font-medium text-[#1A1815] transition-colors hover:bg-[#1A1815] hover:text-[#F8F6F2]"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-[#1A1815]/10 bg-[#EFECE6]/55 px-8 py-16 text-center">
      <h2 className="font-serif text-3xl text-[#1A1815]">{title}</h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#5C564D]">{description}</p>
      {action && <div className="mt-7 flex justify-center">{action}</div>}
    </div>
  );
}
