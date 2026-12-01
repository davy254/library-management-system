import {
  getBookingWindowError,
  libraryDayRange,
  rangesOverlap,
} from './booking-rules';


const now = new Date('2026-12-01T06:00:00Z'); // 09:00 in Nairobi
const at = (iso: string) => new Date(iso);

describe('rangesOverlap', () => {
  const start = at('2026-12-02T07:00:00Z');
  const end = at('2026-12-02T08:00:00Z');

  it('detects a partial overlap', () => {
    expect(
      rangesOverlap(start, end, at('2026-12-02T07:30:00Z'), at('2026-12-02T09:00:00Z')),
    ).toBe(true);
  });

  it('detects one range inside another', () => {
    expect(
      rangesOverlap(start, end, at('2026-12-02T07:15:00Z'), at('2026-12-02T07:45:00Z')),
    ).toBe(true);
  });

  it('detects identical ranges', () => {
    expect(rangesOverlap(start, end, start, end)).toBe(true);
  });

  it('allows back-to-back bookings in either order', () => {
    const next = at('2026-12-02T09:00:00Z');
    expect(rangesOverlap(start, end, end, next)).toBe(false);
    expect(rangesOverlap(end, next, start, end)).toBe(false);
  });

  it('allows ranges that are far apart', () => {
    expect(
      rangesOverlap(start, end, at('2026-12-03T07:00:00Z'), at('2026-12-03T08:00:00Z')),
    ).toBe(false);
  });
});

describe('getBookingWindowError', () => {
  it('accepts a normal booking (10:00 to 11:30 local)', () => {
    expect(
      getBookingWindowError(at('2026-12-02T07:00:00Z'), at('2026-12-02T08:30:00Z'), now),
    ).toBeNull();
  });

  it('accepts a booking that starts exactly at opening (08:00 local)', () => {
    expect(
      getBookingWindowError(at('2026-12-02T05:00:00Z'), at('2026-12-02T06:00:00Z'), now),
    ).toBeNull();
  });

  it('accepts a booking that ends exactly at closing (20:00 local)', () => {
    expect(
      getBookingWindowError(at('2026-12-02T16:30:00Z'), at('2026-12-02T17:00:00Z'), now),
    ).toBeNull();
  });

  it('rejects a booking that starts in the past', () => {
    expect(
      getBookingWindowError(at('2026-12-01T05:00:00Z'), at('2026-12-01T06:00:00Z'), now),
    ).toMatch(/future/);
  });

  it('rejects an end time that is not after the start', () => {
    expect(
      getBookingWindowError(at('2026-12-02T08:00:00Z'), at('2026-12-02T07:00:00Z'), now),
    ).toMatch(/after the start/);
  });

  it('rejects a booking shorter than 30 minutes', () => {
    expect(
      getBookingWindowError(at('2026-12-02T07:00:00Z'), at('2026-12-02T07:15:00Z'), now),
    ).toMatch(/at least 30 minutes/);
  });

  it('rejects a booking longer than 4 hours', () => {
    expect(
      getBookingWindowError(at('2026-12-02T07:00:00Z'), at('2026-12-02T12:30:00Z'), now),
    ).toMatch(/at most 4 hours/);
  });

  it('rejects a booking that starts before opening (07:30 local)', () => {
    expect(
      getBookingWindowError(at('2026-12-02T04:30:00Z'), at('2026-12-02T06:00:00Z'), now),
    ).toMatch(/open 08:00 to 20:00/);
  });

  it('rejects a booking that ends after closing (21:00 local)', () => {
    expect(
      getBookingWindowError(at('2026-12-02T16:00:00Z'), at('2026-12-02T18:00:00Z'), now),
    ).toMatch(/open 08:00 to 20:00/);
  });

  it('judges opening hours in library time, not UTC', () => {
    // 17:00 to 18:00 UTC looks like daytime, but it is 20:00 to 21:00 in Nairobi.
    expect(
      getBookingWindowError(at('2026-12-02T17:00:00Z'), at('2026-12-02T18:00:00Z'), now),
    ).toMatch(/open 08:00 to 20:00/);
  });

  it('rejects a booking that crosses midnight local time', () => {
    // 23:30 to 00:30 local
    expect(
      getBookingWindowError(at('2026-12-02T20:30:00Z'), at('2026-12-02T21:30:00Z'), now),
    ).toMatch(/same day/);
  });

  it('rejects a booking too far ahead', () => {
    expect(
      getBookingWindowError(at('2027-01-05T07:00:00Z'), at('2027-01-05T08:00:00Z'), now),
    ).toMatch(/30 days ahead/);
  });
});

describe('libraryDayRange', () => {
  it('starts at midnight library time, which is 21:00 UTC the day before', () => {
    const range = libraryDayRange('2026-12-05');
    expect(range?.start.toISOString()).toBe('2026-12-04T21:00:00.000Z');
    expect(range?.end.toISOString()).toBe('2026-12-05T21:00:00.000Z');
  });

  it('covers exactly 24 hours', () => {
    const range = libraryDayRange('2026-12-05');
    expect(range!.end.getTime() - range!.start.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it.each(['05-12-2026', '2026-12-5', 'tomorrow', '', '2026-13-01', '2026-02-31'])(
    'rejects %p',
    (value) => {
      expect(libraryDayRange(value)).toBeNull();
    },
  );
});