import request from 'supertest';
import { freezeClock, unfreezeClock } from './helpers/clock';
import {
  bearer,
  createTestApp,
  LIBRARIAN,
  OTHER_PATRON,
  PATRON,
  type TestApp,
} from './helpers/e2e-app';

const NOW = new Date('2026-12-10T09:00:00.000Z'); // 12:00 in Nairobi
const SPACE = 2;

/** A library-time slot the way a browser sends it (with the +03:00 offset). */
const at = (time: string, day = '2026-12-11') => `${day}T${time}:00+03:00`;
const slot = (start: string, end: string, spaceId = SPACE, day?: string) => ({
  spaceId,
  startsAt: at(start, day),
  endsAt: at(end, day),
});

type Row = {
  id: number;
  spaceId: number;
  userId: number;
  status: 'CONFIRMED' | 'CANCELLED';
  startsAt: Date;
  endsAt: Date;
};

/**
 * A small in-memory booking table behind the Prisma mock. findFirst applies the same
 * where filter the real database would, and create and update change the rows, so a
 * conflict is decided by the service's real query and not by a canned answer.
 */
function fakeBookingTable(ctx: TestApp) {
  const rows: Row[] = [];
  const { booking } = ctx.prisma;

  ctx.prisma.$queryRaw.mockResolvedValue([{ id: SPACE }]);

  booking.findFirst.mockImplementation(async ({ where }: { where: any }) =>
    rows.find(
      (r) =>
        r.spaceId === where.spaceId &&
        r.status === where.status &&
        r.startsAt < where.startsAt.lt &&
        r.endsAt > where.endsAt.gt,
    ) ?? null,
  );
  booking.create.mockImplementation(async ({ data }: { data: any }) => {
    const row: Row = { id: rows.length + 1, status: 'CONFIRMED', ...data };
    rows.push(row);
    return row;
  });
  booking.findMany.mockImplementation(async ({ where }: { where: any }) =>
    rows.filter((r) => r.userId === where.userId),
  );
  booking.findUnique.mockImplementation(
    async ({ where }: { where: any }) => rows.find((r) => r.id === where.id) ?? null,
  );
  booking.updateMany.mockImplementation(async ({ where, data }: { where: any; data: any }) => {
    const row = rows.find((r) => r.id === where.id && r.status === where.status);
    if (row) Object.assign(row, data);
    return { count: row ? 1 : 0 };
  });
  booking.findUniqueOrThrow.mockImplementation(
    async ({ where }: { where: any }) => rows.find((r) => r.id === where.id),
  );

  return rows;
}

describe('Space bookings (e2e)', () => {
  let ctx: TestApp;
  let rows: Row[];

  const book = (as: typeof PATRON | typeof OTHER_PATRON, body: object) =>
    request(ctx.server).post('/bookings').set('Authorization', bearer(as)).send(body);

  beforeEach(async () => {
    freezeClock(NOW);
    ctx = await createTestApp();
    rows = fakeBookingTable(ctx);
  });

  afterEach(async () => {
    await ctx.app.close();
    unfreezeClock();
  });

  it('needs a login', async () => {
    await request(ctx.server).post('/bookings').send(slot('10:00', '11:30')).expect(401);
    expect(rows).toHaveLength(0);
  });

  describe('conflicts', () => {
    beforeEach(async () => {
      await book(PATRON, slot('10:00', '11:30')).expect(201);
    });

    it('refuses the identical slot with 409, and stores nothing new', async () => {
      const res = await book(OTHER_PATRON, slot('10:00', '11:30')).expect(409);

      expect(res.body.message).toContain('already booked');
      expect(rows).toHaveLength(1);
    });

    it.each([
      ['overlapping the start', '09:30', '10:30'],
      ['overlapping the end', '11:00', '12:00'],
      ['inside the booking', '10:30', '11:00'],
      ['around the booking', '09:00', '12:00'],
    ])('refuses a slot %s', async (_label, start, end) => {
      await book(OTHER_PATRON, slot(start, end)).expect(409);

      expect(rows).toHaveLength(1);
    });

    it('does not reveal who holds the space', async () => {
      const res = await book(OTHER_PATRON, slot('10:00', '11:30')).expect(409);

      expect(JSON.stringify(res.body)).not.toContain(PATRON.email);
      expect(JSON.stringify(res.body)).not.toContain(`"userId"`);
    });

    it.each([
      ['starts exactly when the booking ends', '11:30', '12:30'],
      ['ends exactly when the booking starts', '08:30', '10:00'],
    ])('allows a back-to-back booking that %s', async (_label, start, end) => {
      await book(OTHER_PATRON, slot(start, end)).expect(201);

      expect(rows).toHaveLength(2);
    });

    it('allows the same time on another day', async () => {
      await book(OTHER_PATRON, slot('10:00', '11:30', SPACE, '2026-12-12')).expect(201);
    });

    it('allows the same time in another space', async () => {
      ctx.prisma.$queryRaw.mockResolvedValue([{ id: 5 }]);

      await book(OTHER_PATRON, slot('10:00', '11:30', 5)).expect(201);
    });

    it('answers 404 for a space that does not exist or is inactive', async () => {
      ctx.prisma.$queryRaw.mockResolvedValue([]);

      await book(OTHER_PATRON, slot('13:00', '14:00', 99)).expect(404);
      expect(rows).toHaveLength(1);
    });
  });

  describe('booking rules', () => {
    it('creates the booking for the person who is logged in, whatever the body says', async () => {
      const res = await book(PATRON, { ...slot('10:00', '11:30'), userId: 99, status: 'CANCELLED' })
        .expect(201);

      expect(res.body).toMatchObject({ userId: PATRON.id, status: 'CONFIRMED' });
    });

    it.each([
      ['starting in the past', slot('08:00', '09:00', SPACE, '2026-12-10')],
      ['ending before it starts', slot('11:00', '10:00')],
      ['shorter than 30 minutes', slot('10:00', '10:15')],
      ['longer than 4 hours', slot('09:00', '14:00')],
      ['before opening time', slot('07:00', '08:30')],
      ['after closing time', slot('19:30', '20:30')],
      ['more than 30 days ahead', slot('10:00', '11:00', SPACE, '2027-02-01')],
      ['with no time zone', { spaceId: SPACE, startsAt: '2026-12-11T10:00:00', endsAt: '2026-12-11T11:00:00' }],
      ['with a made-up date', { spaceId: SPACE, startsAt: '2026-02-31T10:00:00+03:00', endsAt: '2026-02-31T11:00:00+03:00' }],
      ['with a text space id', { ...slot('10:00', '11:00'), spaceId: 'abc' }],
      ['with a space id of 0', slot('10:00', '11:00', 0)],
      ['with no body', {}],
    ])('rejects a booking %s with 400, and stores nothing', async (_label, body) => {
      await book(PATRON, body).expect(400);

      expect(rows).toHaveLength(0);
      expect(ctx.prisma.booking.create).not.toHaveBeenCalled();
    });
  });

  describe('cancelling', () => {
    const cancel = (as: typeof PATRON | typeof OTHER_PATRON | typeof LIBRARIAN, id = 1) =>
      request(ctx.server).patch(`/bookings/${id}/cancel`).set('Authorization', bearer(as));

    beforeEach(async () => {
      await book(PATRON, slot('10:00', '11:30')).expect(201);
    });

    it('lets the owner cancel, and then the slot can be booked again', async () => {
      const res = await cancel(PATRON).expect(200);
      expect(res.body.status).toBe('CANCELLED');

      await book(OTHER_PATRON, slot('10:00', '11:30')).expect(201);
      expect(rows.filter((r) => r.status === 'CONFIRMED')).toHaveLength(1);
    });

    it("refuses another patron with 404, and the booking stays confirmed", async () => {
      await cancel(OTHER_PATRON).expect(404);

      expect(rows[0].status).toBe('CONFIRMED');
    });

    it("lets a librarian cancel someone else's booking", async () => {
      await cancel(LIBRARIAN).expect(200);

      expect(rows[0].status).toBe('CANCELLED');
    });

    it('refuses to cancel twice', async () => {
      await cancel(PATRON).expect(200);

      await cancel(PATRON).expect(409);
    });

    it('answers 404 for a booking that does not exist', async () => {
      await cancel(PATRON, 999).expect(404);
    });

    it('answers 400 for an id that is not a number', async () => {
      await request(ctx.server)
        .patch('/bookings/abc/cancel')
        .set('Authorization', bearer(PATRON))
        .expect(400);
    });
  });

  describe('listing', () => {
    beforeEach(async () => {
      await book(PATRON, slot('10:00', '11:30')).expect(201);
      await book(OTHER_PATRON, slot('13:00', '14:00')).expect(201);
    });

    it('shows a patron only their own bookings', async () => {
      const res = await request(ctx.server)
        .get('/bookings/mine')
        .set('Authorization', bearer(PATRON))
        .expect(200);

      expect(res.body).toHaveLength(1);
      expect(res.body[0].userId).toBe(PATRON.id);
    });

    it('keeps the library-wide list away from patrons', async () => {
      await request(ctx.server)
        .get('/admin/bookings')
        .set('Authorization', bearer(PATRON))
        .expect(403);
    });
  });
});