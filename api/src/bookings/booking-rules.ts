export const LIBRARY_TIME_ZONE = 'Africa/Nairobi';
export const OPENING_MINUTES = 8 * 60;
export const CLOSING_MINUTES = 20 * 60;
export const MIN_DURATION_MINUTES = 30;
export const MAX_DURATION_MINUTES = 240;
export const MAX_DAYS_AHEAD = 30;

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Kenya does not observe daylight saving, so the offset is fixed all year.
export const LIBRARY_UTC_OFFSET = '+03:00';

const libraryClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: LIBRARY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The date (YYYY-MM-DD) and minutes since midnight at the library for a moment in time. */
export function toLibraryTime(moment: Date): { date: string; minutes: number } {
  const parts = Object.fromEntries(
    libraryClock.formatToParts(moment).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function formatMinutes(total: number): string {
  const hours = String(Math.floor(total / 60)).padStart(2, '0');
  const minutes = String(total % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** True when two half-open time ranges share any time. Back-to-back ranges do not overlap. */
export function rangesOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return (
    aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime()
  );
}

/** Returns a message describing the first broken rule, or null when the window is acceptable. */
export function getBookingWindowError(
  startsAt: Date,
  endsAt: Date,
  now: Date,
): string | null {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return 'Invalid date or time.';
  }
  if (startsAt.getTime() <= now.getTime()) {
    return 'Bookings must start in the future.';
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    return 'The end time must be after the start time.';
  }

  const minutes = (endsAt.getTime() - startsAt.getTime()) / MS_PER_MINUTE;
  if (minutes < MIN_DURATION_MINUTES) {
    return `Bookings must last at least ${MIN_DURATION_MINUTES} minutes.`;
  }
  if (minutes > MAX_DURATION_MINUTES) {
    return `Bookings can last at most ${MAX_DURATION_MINUTES / 60} hours.`;
  }

  const start = toLibraryTime(startsAt);
  const end = toLibraryTime(endsAt);

  if (start.date !== end.date) {
    return 'A booking must start and end on the same day.';
  }
  if (start.minutes < OPENING_MINUTES || end.minutes > CLOSING_MINUTES) {
    return `The library is open ${formatMinutes(OPENING_MINUTES)} to ${formatMinutes(CLOSING_MINUTES)}.`;
  }

  const lastDay = toLibraryTime(
    new Date(now.getTime() + MAX_DAYS_AHEAD * MS_PER_DAY),
  ).date;
  if (start.date > lastDay) {
    return `Bookings open up to ${MAX_DAYS_AHEAD} days ahead.`;
  }

  return null;
}

/** The start (inclusive) and end (exclusive) of a calendar day at the library, or null if the date is invalid. */
export function libraryDayRange(
  date: string,
): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }

  const start = new Date(`${date}T00:00:00${LIBRARY_UTC_OFFSET}`);
  if (Number.isNaN(start.getTime())) {
    return null;
  }

  // Reject impossible dates such as 2026-02-31, which some engines roll over to March.
  if (toLibraryTime(start).date !== date) {
    return null;
  }

  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}