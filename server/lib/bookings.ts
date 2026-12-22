export const BOOKING_HOLD_MINUTES = 15;
export const MAX_STAY_NIGHTS = 60;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  return n;
}

export function parseIsoDate(dateStr: string): Date | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map((p) => Number.parseInt(p, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateNights(checkIn: string, checkOut: string): number | null {
  const start = parseIsoDate(checkIn);
  const end = parseIsoDate(checkOut);
  if (!start || !end) return null;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return null;
  return Math.round(diffMs / 86_400_000);
}

export function validateBookingDates(
  checkIn: string,
  checkOut: string,
  now: Date = new Date(),
): { ok: true; nights: number } | { ok: false; message: string } {
  const start = parseIsoDate(checkIn);
  const end = parseIsoDate(checkOut);
  if (!start || !end) {
    return { ok: false, message: 'Dates must be valid ISO calendar dates (YYYY-MM-DD).' };
  }

  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (start.getTime() < todayUtc.getTime()) {
    return { ok: false, message: 'Check-in date cannot be in the past.' };
  }

  const nights = calculateNights(checkIn, checkOut);
  if (nights === null || nights < 1) {
    return { ok: false, message: 'Check-out date must be after check-in date.' };
  }
  if (nights > MAX_STAY_NIGHTS) {
    return { ok: false, message: `Maximum stay length is ${MAX_STAY_NIGHTS} nights.` };
  }

  return { ok: true, nights };
}

/**
 * Half-open interval [checkIn, checkOut) overlap check matching PostgreSQL daterange(check_in, check_out, '[)').
 */
export function dateRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function isBookingHoldActive(
  status: string,
  expiresAt: Date | null,
  now: Date = new Date(),
): boolean {
  if (status === 'confirmed' || status === 'completed') return true;
  if (status === 'pending' && expiresAt !== null) {
    return expiresAt.getTime() > now.getTime();
  }
  return false;
}

export function computeHoldExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + BOOKING_HOLD_MINUTES * 60_000);
}
