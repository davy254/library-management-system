import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  asPrisma,
  createPrismaMock,
  type PrismaMock,
} from '../../test/helpers/prisma-mock';
import { FINE_RATE_PER_DAY, LOAN_PERIOD_DAYS } from './borrow-policy';
import { BorrowRequestsService } from './borrow-requests.service';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const NOW = new Date('2026-12-10T09:00:00.000Z');

// Freeze only the clock; promises and timers keep working normally.
const REAL_EXCEPT_DATE = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

type Loan = Record<string, unknown>;

const loan = (overrides: Loan = {}): Loan => ({
  id: 1,
  status: 'PENDING',
  userId: 3,
  bookId: 18,
  requestedAt: new Date('2026-12-01T08:00:00.000Z'),
  decidedAt: null,
  dueDate: null,
  returnedAt: null,
  fineAmount: 0,
  finePaidAt: null,
  note: null,
  decisionNote: null,
  ...overrides,
});

describe('BorrowRequestsService', () => {
  let prisma: PrismaMock;
  let service: BorrowRequestsService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...REAL_EXCEPT_DATE] });
    prisma = createPrismaMock();
    service = new BorrowRequestsService(asPrisma(prisma));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('create', () => {
    it('rejects a book that does not exist, without creating anything', async () => {
      prisma.book.findUnique.mockResolvedValue(null);

      await expect(service.create(3, { bookId: 999 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.borrowRequest.create).not.toHaveBeenCalled();
    });

    it('rejects a second request while one is pending', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: 18 });
      prisma.borrowRequest.findFirst.mockResolvedValue(loan({ status: 'PENDING' }));

      await expect(service.create(3, { bookId: 18 })).rejects.toThrow(
        'You already have a pending request for this book',
      );
      expect(prisma.borrowRequest.create).not.toHaveBeenCalled();
    });

    it('rejects a request for a book the patron is already borrowing', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: 18 });
      prisma.borrowRequest.findFirst.mockResolvedValue(loan({ status: 'APPROVED' }));

      await expect(service.create(3, { bookId: 18 })).rejects.toThrow(
        'You are already borrowing this book',
      );
    });

    it('only counts pending and approved requests as duplicates, so a returned or rejected book can be requested again', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: 18 });
      prisma.borrowRequest.findFirst.mockResolvedValue(null);
      prisma.borrowRequest.create.mockResolvedValue(loan());

      await service.create(3, { bookId: 18 });

      expect(prisma.borrowRequest.findFirst).toHaveBeenCalledWith({
        where: {
          userId: 3,
          bookId: 18,
          status: { in: ['PENDING', 'APPROVED'] },
        },
      });
    });

    it('creates the request for the caller and sets no server-controlled fields', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: 18 });
      prisma.borrowRequest.findFirst.mockResolvedValue(null);
      prisma.borrowRequest.create.mockResolvedValue(loan({ note: 'For my exam' }));

      const result = await service.create(3, { bookId: 18, note: 'For my exam' });

      const { data } = prisma.borrowRequest.create.mock.calls[0][0];
      expect(data).toEqual({ userId: 3, bookId: 18, note: 'For my exam' });
      expect(data).not.toHaveProperty('status');
      expect(data).not.toHaveProperty('dueDate');
      expect(data).not.toHaveProperty('fineAmount');
      expect(result.isOverdue).toBe(false);
    });
  });

  describe('findMine', () => {
    it("asks only for the caller's own requests, newest first", async () => {
      prisma.borrowRequest.findMany.mockResolvedValue([]);

      await service.findMine(3);

      expect(prisma.borrowRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 3 },
          orderBy: { requestedAt: 'desc' },
        }),
      );
    });

    it.each([
      ['an approved loan past its due date', 'APPROVED', -DAY, true],
      ['an approved loan not yet due', 'APPROVED', DAY, false],
      ['a returned loan, even if it was late', 'RETURNED', -DAY, false],
      ['a pending request', 'PENDING', null, false],
    ])('marks %s correctly as overdue', async (_label, status, offset, overdue) => {
      const dueDate = offset === null ? null : new Date(NOW.getTime() + offset);
      prisma.borrowRequest.findMany.mockResolvedValue([loan({ status, dueDate })]);

      const [request] = await service.findMine(3);

      expect(request.isOverdue).toBe(overdue);
    });
  });

  describe('findAll (librarian list)', () => {
    beforeEach(() => {
      prisma.borrowRequest.findMany.mockResolvedValue([]);
      prisma.borrowRequest.count.mockResolvedValue(0);
    });

    const firstQuery = () => prisma.borrowRequest.findMany.mock.calls[0][0];

    it('shows pending requests oldest first, so the queue is first in, first out', async () => {
      await service.findAll({ status: 'PENDING', overdue: false, page: 1, limit: 10 });

      expect(firstQuery().where).toEqual({ status: 'PENDING' });
      expect(firstQuery().orderBy).toEqual({ requestedAt: 'asc' });
    });

    it('shows other lists newest first', async () => {
      await service.findAll({ status: 'RETURNED', overdue: false, page: 1, limit: 10 });

      expect(firstQuery().orderBy).toEqual({ requestedAt: 'desc' });
    });

    it('treats overdue as approved loans whose due date has passed', async () => {
      await service.findAll({ overdue: true, page: 1, limit: 10 });

      expect(firstQuery().where).toEqual({
        status: 'APPROVED',
        dueDate: { lt: NOW },
      });
    });

    it('keeps the page and page size inside safe limits', async () => {
      const result = await service.findAll({ overdue: false, page: 0, limit: 1000 });

      expect(firstQuery()).toMatchObject({ skip: 0, take: 100 });
      expect(result.meta).toMatchObject({ page: 1, limit: 100 });
    });

    it('skips earlier pages and reports the page count', async () => {
      prisma.borrowRequest.count.mockResolvedValue(25);

      const result = await service.findAll({ overdue: false, page: 2, limit: 10 });

      expect(firstQuery()).toMatchObject({ skip: 10, take: 10 });
      expect(result.meta).toEqual({ total: 25, page: 2, limit: 10, totalPages: 3 });
    });

    it('counts with the same filter it lists with', async () => {
      await service.findAll({ status: 'PENDING', overdue: false, page: 1, limit: 10 });

      expect(prisma.borrowRequest.count).toHaveBeenCalledWith({
        where: { status: 'PENDING' },
      });
    });
  });

  describe('updateStatus', () => {
    const updateData = () => prisma.borrowRequest.updateMany.mock.calls[0][0].data;

    /** Sets up the database answers for one status change. */
    function arrange(
      existing: Loan,
      options: { totalCopies?: number; onLoan?: number; updatedCount?: number } = {},
    ) {
      const { totalCopies = 2, onLoan = 0, updatedCount = 1 } = options;

      prisma.borrowRequest.findUnique.mockResolvedValue(existing);
      prisma.book.findUniqueOrThrow.mockResolvedValue({
        id: existing.bookId,
        title: 'Neuromancer',
        totalCopies,
      });
      prisma.borrowRequest.count.mockResolvedValue(onLoan);
      prisma.borrowRequest.updateMany.mockResolvedValue({ count: updatedCount });
      // The final read returns what the update wrote.
      prisma.borrowRequest.findUniqueOrThrow.mockImplementation(async () => ({
        ...existing,
        ...(prisma.borrowRequest.updateMany.mock.calls[0]?.[0].data ?? {}),
      }));
    }

    it('rejects a request that does not exist', async () => {
      prisma.borrowRequest.findUnique.mockResolvedValue(null);

      await expect(service.updateStatus(99, { status: 'APPROVED' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    describe('the state machine', () => {
      it.each([
        ['PENDING', 'RETURNED'],
        ['APPROVED', 'APPROVED'],
        ['APPROVED', 'REJECTED'],
        ['REJECTED', 'APPROVED'],
        ['REJECTED', 'REJECTED'],
        ['REJECTED', 'RETURNED'],
        ['RETURNED', 'APPROVED'],
        ['RETURNED', 'REJECTED'],
        ['RETURNED', 'RETURNED'],
      ])('refuses to change a %s request to %s', async (from, to) => {
        prisma.borrowRequest.findUnique.mockResolvedValue(loan({ status: from }));

        await expect(
          service.updateStatus(1, { status: to as 'APPROVED' }),
        ).rejects.toThrow(`A ${from} request cannot be changed to ${to}`);

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });
    });

    describe('approving', () => {
      it('records the decision and sets a due date after the loan period', async () => {
        arrange(loan());

        await service.updateStatus(1, { status: 'APPROVED' });

        expect(updateData()).toMatchObject({
          status: 'APPROVED',
          decidedAt: NOW,
          dueDate: new Date(NOW.getTime() + LOAN_PERIOD_DAYS * DAY),
        });
      });

      it('locks the book row before checking stock', async () => {
        arrange(loan());

        await service.updateStatus(1, { status: 'APPROVED' });

        expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
        // A tagged template receives the text parts first, then the values.
        expect(prisma.$queryRaw.mock.calls[0].slice(1)).toEqual([18]);
      });

      it('counts only approved loans of that book against its copies', async () => {
        arrange(loan());

        await service.updateStatus(1, { status: 'APPROVED' });

        expect(prisma.borrowRequest.count).toHaveBeenCalledWith({
          where: { bookId: 18, status: 'APPROVED' },
        });
      });

      it('lets the last copy be approved', async () => {
        arrange(loan(), { totalCopies: 2, onLoan: 1 });

        const result = await service.updateStatus(1, { status: 'APPROVED' });

        expect(result.status).toBe('APPROVED');
      });

      it.each([
        ['all copies are on loan', 1, 1],
        ['more loans than copies exist (inconsistent data)', 1, 3],
      ])('refuses when %s', async (_label, totalCopies, onLoan) => {
        arrange(loan(), { totalCopies, onLoan });

        await expect(service.updateStatus(1, { status: 'APPROVED' })).rejects.toThrow(
          `No copies of "Neuromancer" are available (${onLoan} of ${totalCopies} on loan)`,
        );
        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });

      it('refuses to overwrite a change made by someone else in the meantime', async () => {
        arrange(loan(), { updatedCount: 0 });

        await expect(service.updateStatus(1, { status: 'APPROVED' })).rejects.toThrow(
          'This request was changed by someone else',
        );
      });

      it('only updates the request if it is still in the status that was read', async () => {
        arrange(loan({ status: 'PENDING' }));

        await service.updateStatus(1, { status: 'APPROVED' });

        expect(prisma.borrowRequest.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 1, status: 'PENDING' } }),
        );
      });
    });

    describe('rejecting', () => {
      it('records the decision and the reason, with no due date and no stock check', async () => {
        arrange(loan());

        await service.updateStatus(1, {
          status: 'REJECTED',
          decisionNote: 'Reference copy only',
        });

        expect(updateData()).toEqual({
          status: 'REJECTED',
          decidedAt: NOW,
          decisionNote: 'Reference copy only',
        });
        expect(prisma.$queryRaw).not.toHaveBeenCalled();
        expect(prisma.borrowRequest.count).not.toHaveBeenCalled();
      });

      it('keeps an earlier decision note when no new one is given', async () => {
        arrange(loan({ decisionNote: 'Earlier note' }));

        await service.updateStatus(1, { status: 'REJECTED' });

        expect(updateData().decisionNote).toBe('Earlier note');
      });
    });

    describe('returning a book', () => {
      const dueLateBy = (lateMs: number) =>
        loan({
          status: 'APPROVED',
          dueDate: new Date(NOW.getTime() - lateMs),
          decidedAt: new Date('2026-11-20T09:00:00.000Z'),
        });

      it.each([
        ['2 days early', -2 * DAY, 0],
        ['exactly at the due time', 0, 0],
        ['1 minute late', MINUTE, 1],
        ['exactly 1 day late', DAY, 1],
        ['1 day and 1 minute late', DAY + MINUTE, 2],
        ['3 days and 5 minutes late', 3 * DAY + 5 * MINUTE, 4],
      ])(
        'charges for every started day when returned %s',
        async (_label, lateMs, daysCharged) => {
          arrange(dueLateBy(lateMs));

          const result = await service.updateStatus(1, { status: 'RETURNED' });

          expect(updateData().fineAmount).toBe(daysCharged * FINE_RATE_PER_DAY);
          expect(result.fineAmount).toBe(daysCharged * FINE_RATE_PER_DAY);
        },
      );

      it('records the return time, and does not run the stock check', async () => {
        arrange(dueLateBy(0));

        await service.updateStatus(1, { status: 'RETURNED' });

        expect(updateData()).toMatchObject({ status: 'RETURNED', returnedAt: NOW });
        expect(prisma.$queryRaw).not.toHaveBeenCalled();
      });

      it('is no longer overdue once returned', async () => {
        arrange(dueLateBy(3 * DAY));

        const result = await service.updateStatus(1, { status: 'RETURNED' });

        expect(result.isOverdue).toBe(false);
      });

      it('fails loudly, and changes nothing, if an approved request has no due date', async () => {
        arrange(loan({ status: 'APPROVED', dueDate: null }));

        await expect(
          service.updateStatus(1, { status: 'RETURNED' }),
        ).rejects.toBeInstanceOf(InternalServerErrorException);
        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });
    });
  });
});