import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/current-user.decorator';
import { Prisma } from '../generated/prisma/client';
import {
  asPrisma,
  createPrismaMock,
  type PrismaMock,
} from '../../test/helpers/prisma-mock';
import { ReviewsService } from './reviews.service';

const patron: AuthUser = { id: 3, email: 'patron@example.com', role: 'PATRON' };
const librarian: AuthUser = {
  id: 1,
  email: 'librarian@example.com',
  role: 'LIBRARIAN',
};

const review = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  rating: 5,
  comment: 'Loved it',
  bookId: 18,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  user: { id: 3, name: 'Ann' },
  ...overrides,
});

const grouped = (counts: Partial<Record<1 | 2 | 3 | 4 | 5, number>>) =>
  Object.entries(counts).map(([rating, n]) => ({
    rating: Number(rating),
    _count: { rating: n },
  }));

describe('ReviewsService', () => {
  let prisma: PrismaMock;
  let service: ReviewsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new ReviewsService(asPrisma(prisma));
    prisma.book.findUnique.mockResolvedValue({ id: 18 });
  });

  describe('findForBook', () => {
    beforeEach(() => {
      prisma.review.findMany.mockResolvedValue([]);
      prisma.review.groupBy.mockResolvedValue([]);
    });

    it('rejects a book that does not exist', async () => {
      prisma.book.findUnique.mockResolvedValue(null);

      await expect(service.findForBook(999, 1, 10)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('reports the average, the count and the 1 to 5 breakdown', async () => {
      prisma.review.groupBy.mockResolvedValue(grouped({ 5: 2, 4: 1 }));

      const result = await service.findForBook(18, 1, 10);

      expect(result.summary).toEqual({
        average: 4.7, // (5 + 5 + 4) / 3 = 4.666...
        count: 3,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 },
      });
      expect(result.meta.total).toBe(3);
    });

    it('rounds the average to one decimal place', async () => {
      prisma.review.groupBy.mockResolvedValue(grouped({ 5: 1, 4: 2 }));

      const result = await service.findForBook(18, 1, 10);

      expect(result.summary.average).toBe(4.3); // 13 / 3 = 4.333...
    });

    it('has no average, and zero counts, for a book without reviews', async () => {
      const result = await service.findForBook(18, 1, 10);

      expect(result.summary).toEqual({
        average: null,
        count: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      });
      expect(result.meta.totalPages).toBe(0);
    });

    it('lists the newest reviews first and shows only the reviewer id and name', async () => {
      await service.findForBook(18, 1, 10);

      const query = prisma.review.findMany.mock.calls[0][0];
      expect(query.where).toEqual({ bookId: 18 });
      expect(query.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      expect(query.select.user).toEqual({ select: { id: true, name: true } });
    });

    it('keeps the page and page size inside safe limits', async () => {
      prisma.review.groupBy.mockResolvedValue(grouped({ 5: 120 }));

      const result = await service.findForBook(18, -3, 500);

      expect(prisma.review.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 50 });
      expect(result.meta).toEqual({ total: 120, page: 1, limit: 50, totalPages: 3 });
    });

    it('skips earlier pages', async () => {
      await service.findForBook(18, 3, 5);

      expect(prisma.review.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 5 });
    });
  });

  describe('findMine', () => {
    it('says a patron who returned the book may review it', async () => {
      prisma.review.findUnique.mockResolvedValue(null);
      prisma.borrowRequest.findFirst.mockResolvedValue({ id: 1 });

      await expect(service.findMine(18, 3)).resolves.toEqual({
        eligible: true,
        review: null,
      });
    });

    it('says a patron who has not returned the book may not review it', async () => {
      prisma.review.findUnique.mockResolvedValue(null);
      prisma.borrowRequest.findFirst.mockResolvedValue(null);

      await expect(service.findMine(18, 3)).resolves.toEqual({
        eligible: false,
        review: null,
      });
    });

    it('returns the existing review, and stays eligible to edit it', async () => {
      prisma.review.findUnique.mockResolvedValue(review());
      prisma.borrowRequest.findFirst.mockResolvedValue(null);

      const result = await service.findMine(18, 3);

      expect(result.eligible).toBe(true);
      expect(result.review).toMatchObject({ id: 5 });
    });
  });

  describe('create', () => {
    beforeEach(() => {
      prisma.borrowRequest.findFirst.mockResolvedValue({ id: 1 });
      prisma.review.findUnique.mockResolvedValue(null);
      prisma.review.create.mockImplementation(async ({ data }: { data: object }) =>
        review(data),
      );
    });

    const savedData = () => prisma.review.create.mock.calls[0][0].data;

    it('rejects a book that does not exist', async () => {
      prisma.book.findUnique.mockResolvedValue(null);

      await expect(service.create(999, patron, { rating: 5 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('refuses a patron who has not returned the book', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(null);

      await expect(service.create(18, patron, { rating: 5 })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.review.create).not.toHaveBeenCalled();
    });

    it('counts only returned loans as eligibility, not pending or approved ones', async () => {
      await service.create(18, patron, { rating: 5 });

      expect(prisma.borrowRequest.findFirst).toHaveBeenCalledWith({
        where: { userId: 3, bookId: 18, status: 'RETURNED' },
        select: { id: true },
      });
    });

    it('refuses a second review of the same book', async () => {
      prisma.review.findUnique.mockResolvedValue({ id: 5 });

      await expect(service.create(18, patron, { rating: 4 })).rejects.toThrow(
        'You have already reviewed this book',
      );
      expect(prisma.review.create).not.toHaveBeenCalled();
    });

    it('turns a unique-constraint error into a conflict when two requests race', async () => {
      prisma.review.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.1',
        }),
      );

      await expect(service.create(18, patron, { rating: 5 })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('does not hide other database errors', async () => {
      prisma.review.create.mockRejectedValue(new Error('connection lost'));

      await expect(service.create(18, patron, { rating: 5 })).rejects.toThrow(
        'connection lost',
      );
    });

    it("saves the review for the caller, with the book from the URL", async () => {
      await service.create(18, patron, { rating: 4, comment: 'Solid' });

      expect(savedData()).toEqual({
        bookId: 18,
        userId: 3,
        rating: 4,
        comment: 'Solid',
      });
    });

    it.each([
      ['trims the comment', '  Great read  ', 'Great read'],
      ['stores a blank comment as null', '   ', null],
      ['stores a missing comment as null', undefined, null],
    ])('%s', async (_label, comment, stored) => {
      await service.create(18, patron, { rating: 5, comment });

      expect(savedData().comment).toBe(stored);
    });
  });

  describe('update', () => {
    beforeEach(() => {
      prisma.review.findFirst.mockResolvedValue({ id: 5 });
      prisma.review.update.mockImplementation(async ({ data }: { data: object }) =>
        review(data),
      );
    });

    const updateData = () => prisma.review.update.mock.calls[0][0].data;

    it("only finds the caller's own review, so someone else's id looks like it does not exist", async () => {
      prisma.review.findFirst.mockResolvedValue(null);

      await expect(service.update(5, patron, { rating: 3 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.review.findFirst).toHaveBeenCalledWith({
        where: { id: 5, userId: 3 },
        select: { id: true },
      });
      expect(prisma.review.update).not.toHaveBeenCalled();
    });

    it('does not let a librarian rewrite someone else’s review', async () => {
      prisma.review.findFirst.mockResolvedValue(null);

      await expect(service.update(5, librarian, { rating: 1 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('refuses an update that changes nothing', async () => {
      await expect(service.update(5, patron, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.review.update).not.toHaveBeenCalled();
    });

    it('changes only the rating when only a rating is given', async () => {
      await service.update(5, patron, { rating: 3 });

      expect(updateData()).toEqual({ rating: 3, comment: undefined });
    });

    it.each([
      ['trims a new comment', '  Better on a second read ', 'Better on a second read'],
      ['clears the comment when it is blank', '   ', null],
    ])('%s', async (_label, comment, stored) => {
      await service.update(5, patron, { comment });

      expect(updateData().comment).toBe(stored);
    });
  });

  describe('remove', () => {
    it('lets an author delete their own review', async () => {
      prisma.review.findUnique.mockResolvedValue({ id: 5, userId: 3 });

      await expect(service.remove(5, patron)).resolves.toEqual({ id: 5 });
      expect(prisma.review.delete).toHaveBeenCalledWith({ where: { id: 5 } });
    });

    it("lets a librarian delete someone else's review (moderation)", async () => {
      prisma.review.findUnique.mockResolvedValue({ id: 5, userId: 99 });

      await expect(service.remove(5, librarian)).resolves.toEqual({ id: 5 });
    });

    it("refuses another patron, answering 'not found'", async () => {
      prisma.review.findUnique.mockResolvedValue({ id: 5, userId: 99 });

      await expect(service.remove(5, patron)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.review.delete).not.toHaveBeenCalled();
    });

    it('refuses a review that does not exist', async () => {
      prisma.review.findUnique.mockResolvedValue(null);

      await expect(service.remove(5, librarian)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('summariesForBooks', () => {
    it('makes no query for an empty list', async () => {
      const result = await service.summariesForBooks([]);

      expect(result.size).toBe(0);
      expect(prisma.review.groupBy).not.toHaveBeenCalled();
    });

    it('summarises many books with one grouped query', async () => {
      prisma.review.groupBy.mockResolvedValue([
        { bookId: 18, _avg: { rating: 4.5 }, _count: { rating: 2 } },
        { bookId: 19, _avg: { rating: 4.3333 }, _count: { rating: 3 } },
      ]);

      const result = await service.summariesForBooks([18, 19, 20]);

      expect(prisma.review.groupBy).toHaveBeenCalledTimes(1);
      expect(prisma.review.groupBy.mock.calls[0][0].where).toEqual({
        bookId: { in: [18, 19, 20] },
      });
      expect(result.get(18)).toEqual({ average: 4.5, count: 2 });
      expect(result.get(19)).toEqual({ average: 4.3, count: 3 });
      expect(result.has(20)).toBe(false);
    });
  });
});