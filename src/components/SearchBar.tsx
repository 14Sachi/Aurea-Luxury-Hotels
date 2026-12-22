import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { addDaysIso } from '../lib/format.ts';

interface SearchBarProps {
  initialDestination?: string;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialGuests?: number;
  onSubmitSearch?: (params: {
    destination: string;
    checkIn: string;
    checkOut: string;
    guests: number;
  }) => void;
}

export function SearchBar({
  initialDestination = '',
  initialCheckIn = addDaysIso(14),
  initialCheckOut = addDaysIso(17),
  initialGuests = 2,
  onSubmitSearch,
}: SearchBarProps) {
  const navigate = useNavigate();
  const [destination, setDestination] = useState(initialDestination);
  const [checkIn, setCheckIn] = useState(initialCheckIn);
  const [checkOut, setCheckOut] = useState(initialCheckOut);
  const [guests, setGuests] = useState(initialGuests);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (onSubmitSearch) {
      onSubmitSearch({ destination: destination.trim(), checkIn, checkOut, guests });
      return;
    }
    const sp = new URLSearchParams();
    if (destination.trim()) sp.set('destination', destination.trim());
    if (checkIn) sp.set('checkIn', checkIn);
    if (checkOut) sp.set('checkOut', checkOut);
    if (guests) sp.set('guests', String(guests));
    navigate(`/hotels?${sp.toString()}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-4 border border-[#1A1815]/15 bg-[#F8F6F2] p-5 md:grid-cols-[1.5fr_1fr_1fr_0.7fr_auto] md:items-end"
      aria-label="Search sanctuaries"
    >
      <div>
        <label htmlFor="search-destination" className="block text-xs font-medium text-[#5C564D]">
          Destination
        </label>
        <input
          id="search-destination"
          type="text"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="Lake Como, Kyoto, Paris..."
          className="mt-1.5 w-full border-b border-[#1A1815]/25 bg-transparent py-2 text-sm text-[#1A1815] placeholder:text-[#5C564D]/60 focus:border-[#8C6D14] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="search-checkin" className="block text-xs font-medium text-[#5C564D]">
          Check-in
        </label>
        <input
          id="search-checkin"
          type="date"
          value={checkIn}
          min={addDaysIso(0)}
          onChange={(e) => setCheckIn(e.target.value)}
          className="mt-1.5 w-full border-b border-[#1A1815]/25 bg-transparent py-2 text-sm tabular-nums text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="search-checkout" className="block text-xs font-medium text-[#5C564D]">
          Check-out
        </label>
        <input
          id="search-checkout"
          type="date"
          value={checkOut}
          min={checkIn || addDaysIso(1)}
          onChange={(e) => setCheckOut(e.target.value)}
          className="mt-1.5 w-full border-b border-[#1A1815]/25 bg-transparent py-2 text-sm tabular-nums text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="search-guests" className="block text-xs font-medium text-[#5C564D]">
          Guests
        </label>
        <select
          id="search-guests"
          value={guests}
          onChange={(e) => setGuests(Number(e.target.value))}
          className="mt-1.5 w-full border-b border-[#1A1815]/25 bg-transparent py-2 text-sm tabular-nums text-[#1A1815] focus:border-[#8C6D14] focus:outline-none"
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? 'guest' : 'guests'}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        className="flex h-11 items-center justify-center gap-2 whitespace-nowrap bg-[#1A1815] px-6 text-xs font-medium text-[#F8F6F2] transition-colors hover:bg-[#8C6D14]"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        Search
      </button>
    </form>
  );
}
