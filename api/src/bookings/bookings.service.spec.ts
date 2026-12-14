import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/current-user.decorator';
import { freezeClock, unfreezeClock } from '../../test/helpers/clock';
import {
  asPrisma,
  createPrismaMock,
  type PrismaMock,
} from '../../test/helpers/prisma-mock';
import { BookingsService } from './bookings.service';

const NOW = new Date('2026-12-10T09:00:00.000Z'); // 12:00 in Nairobi
const SPACE_ID = 2;

/** A library-time slot, written the way the API receives it (with the +03:00 offset). */
const at = (time: string, day = '2026-12-11') => `${day}T${time}:00+03:00`;

const patron: AuthUser = { id: 3, email: 'patron@example.com', role: 'PATRON' };
const librarian: AuthUser = {
  id: 1,
  email: 'librarian@example.com',
  role: 'LIBRARIAN',
};

type Row = Record<string, unknown>;

const booking = (overrides: Row = {}): Row => ({
  id: 10,
  spaceId: SPACE_ID,
  userId: 3,
  status: 'CONFIRMED',
  startsAt: new Date(at('10:00')),
  endsAt: new Date(at('11:30')),
  createdAt: new Date('2026-12-05T08:00:00.000Z'),
  ...overrides,
});

/**
 * Makes findFirst behave like the database: it applies the same where filter
 * (space, status, starts before the new end, ends after the new start) to these rows.
 */
function fakeBookingTable(prisma: PrismaMock, existing: Row[]) {
  prisma.booking.findFirst.mockImplementation(async ({ where }) => {
    return (
      existing.find(
        (row) =>
          row.spaceId === where.spaceId &&
          row.status === where.status &&
          (row.startsAt as Date) < where.startsAt.lt &&
          (row.endsAt as Date) > where.endsAt.gt,
      ) ?? null
    );
  });
}

describe('BookingsService', () => {
  let prisma: PrismaMock;
  let service: BookingsService;

  beforeEach(() => {
    freezeClock(NOW);
    prisma = createPrismaMock();
    service = new BookingsService(asPrisma(prisma));
  });

  afterEach(() => {
    unfreezeClock();
  });

  describe('listSpaces', () => {
    it('lists only active spaces, alphabetically', async () => {
      prisma.space.findMany.mockResolvedValue([]);

      await service.listSpaces();

      expect(prisma.space.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      });
    });
  });

  describe('create', () => {
    const request = (start = '10:00', end = '11:30', day = '2026-12-11') => ({
      spaceId: SPACE_ID,
      startsAt: at(start, day),
      endsAt: at(end, day),
    });

    beforeEach(() => {
      prisma.$queryRaw.mockResolvedValue([{ id: SPACE_ID }]);
      prisma.booking.findFirst.mockResolvedValue(null);
      prisma.booking.create.mockImplementation(
        async ({ data }: { data: Row }) => ({ id: 11, status: 'CONFIRMED', ...data }),
      );
    });

    describe('booking rules (checked before the database is touched)', () => {
      it.each([
        ['starts in the past', request('08:00', '09:00', '2026-12-10'), 'Bookings must start in the future.'],
        ['ends before it starts', request('11:00', '10:00'), 'The end time must be after the start time.'],
        ['is shorter than 30 minutes', request('10:00', '10:15'), 'at least 30 minutes'],
        ['starts before opening time', request('07:00', '08:30'), 'The library is open 08:00 to 20:00.'],
        ['is not a real date', { spaceId: SPACE_ID, startsAt: 'garbage', endsAt: at('11:00') }, 'Invalid date or time.'],
      ])('rejects a booking that %s', async (_label, dto, message) => {
        await expect(service.create(3, dto)).rejects.toBeInstanceOf(BadRequestException);
        await expect(service.create(3, dto)).rejects.toThrow(message);

        expect(prisma.$transaction).not.toHaveBeenCalled();
      });
    });

    describe('conflict detection', () => {
      it.each([
        ['the identical slot', '10:00', '11:30'],
        ['a slot overlapping the start', '09:30', '10:30'],
        ['a slot overlapping the end', '11:00', '12:00'],
        ['a slot inside the existing one', '10:30', '11:00'],
        ['a slot around the existing one', '09:00', '12:00'],
      ])('refuses %s', async (_label, start, end) => {
        fakeBookingTable(prisma, [booking()]);

        await expect(service.create(3, request(start, end))).rejects.toBeInstanceOf(
          ConflictException,
        );
        expect(prisma.booking.create).not.toHaveBeenCalled();
      });

      it.each([
        ['one that starts exactly when the other ends', '11:30', '12:30'],
        ['one that ends exactly when the other starts', '08:30', '10:00'],
      ])('allows back-to-back bookings: %s', async (_label, start, end) => {
        fakeBookingTable(prisma, [booking()]);

        await expect(service.create(3, request(start, end))).resolves.toMatchObject({
          status: 'CONFIRMED',
        });
      });

      it('allows the same time on another day', async () => {
        fakeBookingTable(prisma, [booking()]);

        await expect(
          service.create(3, request('10:00', '11:30', '2026-12-12')),
        ).resolves.toBeDefined();
      });

      it('allows the same time in another space', async () => {
        fakeBookingTable(prisma, [booking({ spaceId: 5 })]);

        await expect(service.create(3, request())).resolves.toBeDefined();
      });

      it('ignores cancelled bookings, so a cancelled slot can be booked again', async () => {
        fakeBookingTable(prisma, [booking({ status: 'CANCELLED' })]);

        await expect(service.create(3, request())).resolves.toBeDefined();
      });

      it('asks the database about confirmed bookings that overlap the new range', async () => {
        await service.create(3, request());

        expect(prisma.booking.findFirst).toHaveBeenCalledWith({
          where: {
            spaceId: SPACE_ID,
            status: 'CONFIRMED',
            startsAt: { lt: new Date(at('11:30')) },
            endsAt: { gt: new Date(at('10:00')) },
          },
        });
      });

      it('does not reveal who holds the space', async () => {
        fakeBookingTable(prisma, [booking({ userId: 99 })]);

        const error = await service.create(3, request()).catch((e: Error) => e);

        expect((error as Error).message).toBe(
          'This space is already booked for part of that time. Choose another time or space.',
        );
      });
    });

    describe('the space', () => {
      it('rejects a space that does not exist or is inactive, before checking conflicts', async () => {
        prisma.$queryRaw.mockResolvedValue([]);

        await expect(service.create(3, request())).rejects.toThrow('Space 2 not found');
        expect(prisma.booking.findFirst).not.toHaveBeenCalled();
        expect(prisma.booking.create).not.toHaveBeenCalled();
      });

      it('locks the space row so two simultaneous bookings run one at a time', async () => {
        await service.create(3, request());

        expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
        expect(prisma.$queryRaw.mock.calls[0].slice(1)).toEqual([SPACE_ID]);
      });
    });

    it('creates the booking for the caller, with parsed times and no client-set fields', async () => {
      const result = await service.create(3, request());

      const { data } = prisma.booking.create.mock.calls[0][0];
      expect(data).toEqual({
        spaceId: SPACE_ID,
        userId: 3,
        startsAt: new Date(at('10:00')),
        endsAt: new Date(at('11:30')),
      });
      expect(result).toMatchObject({ id: 11, status: 'CONFIRMED' });
    });
  });

  describe('findMine', () => {
    it("asks only for the caller's bookings, latest first", async () => {
      prisma.booking.findMany.mockResolvedValue([]);

      await service.findMine(3);

      expect(prisma.booking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 3 },
          orderBy: { startsAt: 'desc' },
        }),
      );
    });
  });

  describe('cancel', () => {
    function arrange(existing: Row | null, updatedCount = 1) {
      prisma.booking.findUnique.mockResolvedValue(existing);
      prisma.booking.updateMany.mockResolvedValue({ count: updatedCount });
      prisma.booking.findUniqueOrThrow.mockResolvedValue({
        ...(existing ?? {}),
        status: 'CANCELLED',
      });
    }

    it('lets the owner cancel an upcoming booking', async () => {
      arrange(booking());

      const result = await service.cancel(10, patron);

      expect(prisma.booking.updateMany).toHaveBeenCalledWith({
        where: { id: 10, status: 'CONFIRMED' },
        data: { status: 'CANCELLED' },
      });
      expect(result.status).toBe('CANCELLED');
    });

    it("lets a librarian cancel someone else's booking", async () => {
      arrange(booking({ userId: 99 }));

      await expect(service.cancel(10, librarian)).resolves.toMatchObject({
        status: 'CANCELLED',
      });
    });

    it("refuses another patron, and answers 'not found' so booking ids are not revealed", async () => {
      arrange(booking({ userId: 99 }));

      await expect(service.cancel(10, patron)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.booking.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a booking that does not exist', async () => {
      arrange(null);

      await expect(service.cancel(10, patron)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a booking that is already cancelled', async () => {
      arrange(booking({ status: 'CANCELLED' }));

      await expect(service.cancel(10, patron)).rejects.toThrow('already cancelled');
      expect(prisma.booking.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a booking that has already ended, including one ending right now', async () => {
      arrange(booking({ endsAt: new Date(NOW.getTime()) }));

      await expect(service.cancel(10, patron)).rejects.toThrow('already ended');
    });

    it('allows a booking that ends one millisecond from now', async () => {
      arrange(booking({ endsAt: new Date(NOW.getTime() + 1) }));

      await expect(service.cancel(10, patron)).resolves.toBeDefined();
    });

    it('refuses to overwrite a change made by someone else in the meantime', async () => {
      arrange(booking(), 0);

      await expect(service.cancel(10, patron)).rejects.toThrow('changed by someone else');
    });
  });

  describe('findAll (librarian list)', () => {
    beforeEach(() => {
      prisma.booking.findMany.mockResolvedValue([]);
      prisma.booking.count.mockResolvedValue(0);
    });

    const base = { upcoming: false, page: 1, limit: 20 };
    const firstQuery = () => prisma.booking.findMany.mock.calls[0][0];

    it('rejects a date that is not a real calendar date, without querying', async () => {
      await expect(
        service.findAll({ ...base, date: '2026-02-31' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.booking.findMany).not.toHaveBeenCalled();
    });

    it('treats a date as a day at the library, which starts at 21:00 UTC the day before', async () => {
      await service.findAll({ ...base, date: '2026-12-05' });

      expect(firstQuery().where.AND).toContainEqual({
        startsAt: { lt: new Date('2026-12-05T21:00:00.000Z') },
        endsAt: { gt: new Date('2026-12-04T21:00:00.000Z') },
      });
    });

    it('applies every filter at once instead of letting one overwrite another', async () => {
      await service.findAll({
        ...base,
        spaceId: 2,
        status: 'CANCELLED',
        date: '2026-12-05',
        upcoming: true,
      });

      const { AND } = firstQuery().where;
      expect(AND).toHaveLength(4);
      expect(AND).toContainEqual({ spaceId: 2 });
      expect(AND).toContainEqual({ status: 'CANCELLED' });
      // the day filter and the "upcoming" filter both limit endsAt, and both must survive
      expect(AND).toContainEqual({
        startsAt: { lt: new Date('2026-12-05T21:00:00.000Z') },
        endsAt: { gt: new Date('2026-12-04T21:00:00.000Z') },
      });
      expect(AND).toContainEqual({ status: 'CONFIRMED', endsAt: { gt: NOW } });
    });

    it('applies no condition at all when no filter is given', async () => {
      await service.findAll(base);

      expect(firstQuery().where).toEqual({ AND: [] });
    });

    it.each([
      ['a day', { date: '2026-12-05', upcoming: false }, 'asc'],
      ['upcoming bookings', { upcoming: true }, 'asc'],
      ['the general list', { upcoming: false }, 'desc'],
    ])('orders %s %s first', async (_label, filter, direction) => {
      await service.findAll({ ...base, ...filter });

      expect(firstQuery().orderBy).toEqual({ startsAt: direction });
    });

    it('keeps the page and page size inside safe limits and reports the page count', async () => {
      prisma.booking.count.mockResolvedValue(250);

      const result = await service.findAll({ ...base, page: 0, limit: 1000 });

      expect(firstQuery()).toMatchObject({ skip: 0, take: 100 });
      expect(result.meta).toEqual({ total: 250, page: 1, limit: 100, totalPages: 3 });
    });
  });
});