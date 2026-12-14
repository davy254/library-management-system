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

const NOW = new Date('2026-12-10T09:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const BOOK = 10;
const NAMES: Record<number, string> = { 1: 'Lib', 3: 'Pat', 4: 'Olu' };

type Account = typeof PATRON | typeof OTHER_PATRON | typeof LIBRARIAN;
type Status = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED';
type Args = { where: any; data?: any; skip?: number; take?: number };

type Loan = {
  id: number;
  userId: number;
  bookId: number;
  status: Status;
  requestedAt: Date;
  decidedAt: Date | null;
  dueDate: Date | null;
  returnedAt: Date | null;
  fineAmount: number;
  finePaidAt: Date | null;
  note: string | null;
  decisionNote: string | null;
};

type ReviewRow = {
  id: number;
  bookId: number;
  userId: number;
  rating: number;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
  user: { id: number; name: string };
};

const matchesStatus = (actual: Status, wanted: Status | { in: Status[] }) =>
  typeof wanted === 'string' ? actual === wanted : wanted.in.includes(actual);

/**
 * In-memory loan and review tables behind the Prisma mock. Each fake applies the same
 * where filter the real database would, and create, update and delete really change
 * the rows, so the services' own queries decide every outcome.
 */
function fakeLibrary(ctx: TestApp) {
  const { prisma } = ctx;
  const loans: Loan[] = [];
  const reviews: ReviewRow[] = [];
  const book = { id: BOOK, title: 'Dune', author: 'Frank Herbert', totalCopies: 1 };
  let nextReviewId = 1;

  const summary = { id: book.id, title: book.title, author: book.author };
  const view = (loan: Loan) => ({ ...loan, book: summary });

  prisma.$queryRaw.mockResolvedValue([{ id: BOOK }]);

  prisma.book.findUnique.mockImplementation(async ({ where }: Args) =>
    where.id === BOOK ? book : null,
  );
  prisma.book.findUniqueOrThrow.mockImplementation(async () => book);

  prisma.borrowRequest.findFirst.mockImplementation(async ({ where }: Args) => {
    const found = loans.find(
      (l) =>
        l.userId === where.userId &&
        l.bookId === where.bookId &&
        matchesStatus(l.status, where.status),
    );
    return found ? { ...found } : null;
  });
  prisma.borrowRequest.create.mockImplementation(async ({ data }: Args) => {
    const row: Loan = {
      id: loans.length + 1,
      status: 'PENDING',
      requestedAt: new Date(),
      decidedAt: null,
      dueDate: null,
      returnedAt: null,
      fineAmount: 0,
      finePaidAt: null,
      note: data.note ?? null,
      decisionNote: null,
      userId: data.userId,
      bookId: data.bookId,
    };
    loans.push(row);
    return view(row);
  });
  prisma.borrowRequest.findMany.mockImplementation(async ({ where }: Args) =>
    loans.filter((l) => l.userId === where.userId).map(view),
  );
  prisma.borrowRequest.findUnique.mockImplementation(async ({ where }: Args) => {
    const found = loans.find((l) => l.id === where.id);
    return found ? { ...found } : null;
  });
  prisma.borrowRequest.findUniqueOrThrow.mockImplementation(async ({ where }: Args) =>
    view(loans.find((l) => l.id === where.id)!),
  );
  prisma.borrowRequest.count.mockImplementation(
    async ({ where }: Args) =>
      loans.filter((l) => l.bookId === where.bookId && l.status === where.status).length,
  );
  prisma.borrowRequest.updateMany.mockImplementation(async ({ where, data }: Args) => {
    const row = loans.find((l) => l.id === where.id && l.status === where.status);
    if (row) Object.assign(row, data);
    return { count: row ? 1 : 0 };
  });

  prisma.review.findUnique.mockImplementation(async ({ where }: Args) => {
    const found = where.bookId_userId
      ? reviews.find(
          (r) =>
            r.bookId === where.bookId_userId.bookId &&
            r.userId === where.bookId_userId.userId,
        )
      : reviews.find((r) => r.id === where.id);
    return found ? { ...found } : null;
  });
  prisma.review.findFirst.mockImplementation(async ({ where }: Args) => {
    const found = reviews.find((r) => r.id === where.id && r.userId === where.userId);
    return found ? { ...found } : null;
  });
  prisma.review.create.mockImplementation(async ({ data }: Args) => {
    const row: ReviewRow = {
      id: nextReviewId++,
      createdAt: new Date(),
      updatedAt: new Date(),
      user: { id: data.userId, name: NAMES[data.userId] },
      ...data,
    };
    reviews.push(row);
    return { ...row };
  });
  prisma.review.update.mockImplementation(async ({ where, data }: Args) => {
    const row = reviews.find((r) => r.id === where.id)!;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) (row as Record<string, unknown>)[key] = value;
    }
    row.updatedAt = new Date();
    return { ...row };
  });
  prisma.review.delete.mockImplementation(async ({ where }: Args) => {
    reviews.splice(
      reviews.findIndex((r) => r.id === where.id),
      1,
    );
  });
  prisma.review.findMany.mockImplementation(async ({ where, skip = 0, take = 10 }: Args) =>
    reviews
      .filter((r) => r.bookId === where.bookId)
      .sort((a, b) => b.id - a.id)
      .slice(skip, skip + take),
  );
  prisma.review.groupBy.mockImplementation(async ({ where }: Args) => {
    const counts = new Map<number, number>();
    for (const r of reviews.filter((row) => row.bookId === where.bookId)) {
      counts.set(r.rating, (counts.get(r.rating) ?? 0) + 1);
    }
    return [...counts].map(([rating, n]) => ({ rating, _count: { rating: n } }));
  });

  return { loans, reviews, book };
}

describe('Borrow, return and review (e2e)', () => {
  let ctx: TestApp;
  let lib: ReturnType<typeof fakeLibrary>;

  const requestLoan = (who: Account, body: object = { bookId: BOOK }) =>
    request(ctx.server).post('/borrow-requests').set('Authorization', bearer(who)).send(body);

  const decide = (id: number, status?: string, who: Account = LIBRARIAN) =>
    request(ctx.server)
      .patch(`/admin/borrow-requests/${id}`)
      .set('Authorization', bearer(who))
      .send({ status });

  const myLoans = (who: Account) =>
    request(ctx.server).get('/borrow-requests/mine').set('Authorization', bearer(who));

  const reviewState = (who: Account) =>
    request(ctx.server).get(`/books/${BOOK}/reviews/mine`).set('Authorization', bearer(who));

  const postReview = (who: Account, body: object, bookId: number | string = BOOK) =>
    request(ctx.server)
      .post(`/books/${bookId}/reviews`)
      .set('Authorization', bearer(who))
      .send(body);

  const editReview = (who: Account, id: number, body: object) =>
    request(ctx.server).patch(`/reviews/${id}`).set('Authorization', bearer(who)).send(body);

  const deleteReview = (who: Account, id: number) =>
    request(ctx.server).delete(`/reviews/${id}`).set('Authorization', bearer(who));

  const publicReviews = (query = '') => request(ctx.server).get(`/books/${BOOK}/reviews${query}`);

  /** Asks, approves and returns the book. Returns the loan id. */
  async function borrowAndReturn(who: Account) {
    const created = await requestLoan(who).expect(201);
    const id: number = created.body.id;
    await decide(id, 'APPROVED').expect(200);
    await decide(id, 'RETURNED').expect(200);
    return id;
  }

  /** Moves the frozen clock. New requests get fresh tokens, so they stay valid. */
  const travelTo = (date: Date) => jest.setSystemTime(date);

  beforeEach(async () => {
    freezeClock(NOW);
    ctx = await createTestApp();
    lib = fakeLibrary(ctx);
  });

  afterEach(async () => {
    await ctx.app.close();
    unfreezeClock();
  });

  describe('the full journey', () => {
    it('takes a patron from request to review, and each step unlocks the next', async () => {
      const created = await requestLoan(PATRON, { bookId: BOOK, note: 'For my thesis' }).expect(201);
      expect(created.body).toMatchObject({
        status: 'PENDING',
        userId: PATRON.id,
        note: 'For my thesis',
        isOverdue: false,
      });
      const id: number = created.body.id;

      // A pending request is not enough to review.
      expect((await reviewState(PATRON).expect(200)).body).toEqual({ eligible: false, review: null });
      await postReview(PATRON, { rating: 5 }).expect(403);

      const approved = await decide(id, 'APPROVED').expect(200);
      expect(approved.body.status).toBe('APPROVED');
      expect(new Date(approved.body.dueDate).getTime()).toBe(NOW.getTime() + 14 * DAY);

      // Holding the book is not enough either.
      await postReview(PATRON, { rating: 5 }).expect(403);

      const returned = await decide(id, 'RETURNED').expect(200);
      expect(returned.body).toMatchObject({ status: 'RETURNED', fineAmount: 0 });

      expect((await reviewState(PATRON).expect(200)).body).toEqual({ eligible: true, review: null });

      const review = await postReview(PATRON, { rating: 4, comment: 'Great' }).expect(201);
      expect(review.body).toMatchObject({
        rating: 4,
        comment: 'Great',
        bookId: BOOK,
        user: { id: PATRON.id, name: 'Pat' },
      });

      // Anyone, even a visitor, can now read it, with the rating summary.
      const list = await publicReviews().expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.summary).toEqual({
        average: 4,
        count: 1,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
      });
    });

    it('shows each patron only their own loans', async () => {
      await requestLoan(PATRON).expect(201);
      await decide(1, 'APPROVED').expect(200);
      await decide(1, 'RETURNED').expect(200);
      await requestLoan(OTHER_PATRON).expect(201);

      const mine = await myLoans(PATRON).expect(200);

      expect(mine.body).toHaveLength(1);
      expect(mine.body[0].userId).toBe(PATRON.id);
    });
  });

  describe('late returns and fines', () => {
    let loanId: number;

    beforeEach(async () => {
      loanId = (await requestLoan(PATRON).expect(201)).body.id;
      await decide(loanId, 'APPROVED').expect(200);
    });

    const dueDate = () => new Date(NOW.getTime() + 14 * DAY);

    it('charges nothing when the book comes back exactly on the due date', async () => {
      travelTo(dueDate());

      const res = await decide(loanId, 'RETURNED').expect(200);

      expect(res.body.fineAmount).toBe(0);
    });

    it.each([
      ['one minute late', 60 * 1000, 20],
      ['exactly one day late', DAY, 20],
      ['one day and an hour late', DAY + HOUR, 40],
      ['a week late', 7 * DAY, 140],
    ])('charges 20 KES per started day: %s', async (_label, lateByMs, fine) => {
      travelTo(new Date(dueDate().getTime() + lateByMs));

      const res = await decide(loanId, 'RETURNED').expect(200);

      expect(res.body.fineAmount).toBe(fine);
    });

    it('marks a loan overdue only once the due date has passed', async () => {
      travelTo(new Date(dueDate().getTime() - HOUR));
      expect((await myLoans(PATRON).expect(200)).body[0].isOverdue).toBe(false);

      travelTo(new Date(dueDate().getTime() + HOUR));
      expect((await myLoans(PATRON).expect(200)).body[0].isOverdue).toBe(true);
    });
  });

  describe('stock and the request lifecycle', () => {
    it('refuses to approve a loan while the only copy is out, then allows it after the return', async () => {
      const a: number = (await requestLoan(PATRON).expect(201)).body.id;
      const b: number = (await requestLoan(OTHER_PATRON).expect(201)).body.id;
      await decide(a, 'APPROVED').expect(200);

      const refused = await decide(b, 'APPROVED').expect(409);
      expect(refused.body.message).toContain('No copies');
      expect(lib.loans[1].status).toBe('PENDING');

      await decide(a, 'RETURNED').expect(200);
      await decide(b, 'APPROVED').expect(200);
    });

    it('lets two copies go out at once when the library owns two', async () => {
      lib.book.totalCopies = 2;
      const a: number = (await requestLoan(PATRON).expect(201)).body.id;
      const b: number = (await requestLoan(OTHER_PATRON).expect(201)).body.id;

      await decide(a, 'APPROVED').expect(200);
      await decide(b, 'APPROVED').expect(200);
    });

    it.each([
      ['returning a request that was never approved', [], 'RETURNED'],
      ['approving twice', ['APPROVED'], 'APPROVED'],
      ['approving a rejected request', ['REJECTED'], 'APPROVED'],
      ['rejecting an approved request', ['APPROVED'], 'REJECTED'],
      ['returning twice', ['APPROVED', 'RETURNED'], 'RETURNED'],
    ])('refuses %s with 409', async (_label, earlier, last) => {
      const id: number = (await requestLoan(PATRON).expect(201)).body.id;
      for (const status of earlier) {
        await decide(id, status).expect(200);
      }

      await decide(id, last).expect(409);
    });

    it('refuses a second request while one is pending', async () => {
      await requestLoan(PATRON).expect(201);

      const res = await requestLoan(PATRON).expect(409);

      expect(res.body.message).toContain('pending');
      expect(lib.loans).toHaveLength(1);
    });

    it('refuses a second request while the book is on loan', async () => {
      const id: number = (await requestLoan(PATRON).expect(201)).body.id;
      await decide(id, 'APPROVED').expect(200);

      const res = await requestLoan(PATRON).expect(409);

      expect(res.body.message).toContain('already borrowing');
    });

    it('allows a new request once the book has been returned', async () => {
      await borrowAndReturn(PATRON);

      await requestLoan(PATRON).expect(201);
    });

    it('answers 404 for a book that does not exist', async () => {
      await requestLoan(PATRON, { bookId: 999 }).expect(404);

      expect(lib.loans).toHaveLength(0);
    });

    it.each([
      ['a text book id', { bookId: 'abc' }],
      ['a book id of 0', { bookId: 0 }],
      ['no book id', {}],
      ['a note over 300 characters', { bookId: BOOK, note: 'n'.repeat(301) }],
    ])('rejects %s with 400 and stores nothing', async (_label, body) => {
      await requestLoan(PATRON, body).expect(400);

      expect(lib.loans).toHaveLength(0);
    });

    it('answers 404 when the librarian decides on a request that does not exist', async () => {
      await decide(999, 'APPROVED').expect(404);
    });

    it.each([
      ['an unknown status', 'DONE'],
      ['PENDING, which is not a decision', 'PENDING'],
      ['no status', undefined],
    ])('rejects %s with 400', async (_label, status) => {
      const id: number = (await requestLoan(PATRON).expect(201)).body.id;

      await decide(id, status).expect(400);

      expect(lib.loans[0].status).toBe('PENDING');
    });

    it('does not let a patron approve their own request', async () => {
      const id: number = (await requestLoan(PATRON).expect(201)).body.id;

      await decide(id, 'APPROVED', PATRON).expect(403);

      expect(lib.loans[0].status).toBe('PENDING');
    });
  });

  describe('who may review', () => {
    it.each([
      ['never asked to borrow it', []],
      ['only asked to borrow it', ['ASK']],
      ['was approved but has not returned it', ['ASK', 'APPROVED']],
      ['was rejected', ['ASK', 'REJECTED']],
    ])('refuses a patron who %s', async (_label, steps) => {
      let id = 0;
      for (const step of steps) {
        if (step === 'ASK') {
          id = (await requestLoan(PATRON).expect(201)).body.id;
        } else {
          await decide(id, step).expect(200);
        }
      }

      const res = await postReview(PATRON, { rating: 5 }).expect(403);

      expect(res.body.message).toContain('borrowed and returned');
      expect(lib.reviews).toHaveLength(0);
    });

    it("does not count somebody else's return", async () => {
      await borrowAndReturn(OTHER_PATRON);

      await postReview(PATRON, { rating: 5 }).expect(403);
    });

    it('answers 404 for a book that does not exist, when reading or writing', async () => {
      await publicReviews().expect(200);
      await request(ctx.server).get('/books/999/reviews').expect(404);
      await postReview(PATRON, { rating: 5 }, 999).expect(404);
    });

    it('answers 400 for a book id that is not a number', async () => {
      await request(ctx.server).get('/books/abc/reviews').expect(400);
    });
  });

  describe('writing a review', () => {
    beforeEach(async () => {
      await borrowAndReturn(PATRON);
    });

    it('needs a login', async () => {
      await request(ctx.server).post(`/books/${BOOK}/reviews`).send({ rating: 5 }).expect(401);
    });

    it('stores the logged-in patron as the author, whatever the body says', async () => {
      await postReview(PATRON, { rating: 5, userId: 99, bookId: 77 }).expect(201);

      const { data } = ctx.prisma.review.create.mock.calls[0][0];
      expect(data).toMatchObject({ userId: PATRON.id, bookId: BOOK });
      expect(Object.keys(data).sort()).toEqual(['bookId', 'comment', 'rating', 'userId']);
    });

    it.each([
      ['a blank comment becomes null', '   ', null],
      ['a comment is trimmed', '  Nice read  ', 'Nice read'],
      ['no comment is stored as null', undefined, null],
    ])('%s', async (_label, comment, stored) => {
      await postReview(PATRON, { rating: 5, comment }).expect(201);

      expect(lib.reviews[0].comment).toBe(stored);
    });

    it.each([1, 5])('accepts the boundary rating %i', async (rating) => {
      await postReview(PATRON, { rating }).expect(201);
    });

    it.each([
      ['a rating of 0', { rating: 0 }],
      ['a rating of 6', { rating: 6 }],
      ['a negative rating', { rating: -1 }],
      ['a half-star rating', { rating: 3.5 }],
      ['a rating sent as text', { rating: '5' }],
      ['no rating', { comment: 'No stars' }],
      ['a comment over 1000 characters', { rating: 5, comment: 'c'.repeat(1001) }],
      ['a number as the comment', { rating: 5, comment: 12345 }],
    ])('rejects %s with 400 and stores nothing', async (_label, body) => {
      await postReview(PATRON, body).expect(400);

      expect(lib.reviews).toHaveLength(0);
      expect(ctx.prisma.review.create).not.toHaveBeenCalled();
    });

    it('refuses a second review of the same book with 409', async () => {
      await postReview(PATRON, { rating: 5 }).expect(201);

      await postReview(PATRON, { rating: 1 }).expect(409);

      expect(lib.reviews).toHaveLength(1);
      expect(lib.reviews[0].rating).toBe(5);
    });
  });

  describe('editing, deleting and moderation', () => {
    beforeEach(async () => {
      await borrowAndReturn(PATRON);
      await borrowAndReturn(OTHER_PATRON);
      await postReview(PATRON, { rating: 5, comment: 'Loved it' }).expect(201);
      await postReview(OTHER_PATRON, { rating: 3 }).expect(201);
    });

    it('shows a patron their own review and that they may write one', async () => {
      const res = await reviewState(PATRON).expect(200);

      expect(res.body).toMatchObject({ eligible: true, review: { id: 1, rating: 5 } });
    });

    it('lists newest first and paginates', async () => {
      const first = await publicReviews('?limit=1').expect(200);
      expect(first.body.data.map((r: { id: number }) => r.id)).toEqual([2]);
      expect(first.body.meta).toEqual({ total: 2, page: 1, limit: 1, totalPages: 2 });

      const second = await publicReviews('?limit=1&page=2').expect(200);
      expect(second.body.data.map((r: { id: number }) => r.id)).toEqual([1]);
    });

    it('rejects a page that is not a number with 400', async () => {
      await publicReviews('?page=abc').expect(400);
    });

    it('keeps the average and the star breakdown in step with edits and deletes', async () => {
      const summary = async () => (await publicReviews().expect(200)).body.summary;

      expect(await summary()).toEqual({
        average: 4,
        count: 2,
        distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 },
      });

      await editReview(PATRON, 1, { rating: 4 }).expect(200);
      expect((await summary()).average).toBe(3.5);

      await deleteReview(OTHER_PATRON, 2).expect(200);
      expect(await summary()).toEqual({
        average: 4,
        count: 1,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
      });
    });

    it('lets the author change the rating and keeps the comment', async () => {
      const res = await editReview(PATRON, 1, { rating: 4 }).expect(200);

      expect(res.body).toMatchObject({ rating: 4, comment: 'Loved it' });
    });

    it('clears the comment when it is sent blank', async () => {
      const res = await editReview(PATRON, 1, { comment: '   ' }).expect(200);

      expect(res.body.comment).toBeNull();
      expect(res.body.rating).toBe(5);
    });

    it('refuses an edit that changes nothing with 400', async () => {
      const res = await editReview(PATRON, 1, {}).expect(400);

      expect(res.body.message).toContain('rating or a comment');
    });

    it.each([
      ['a rating of 6', { rating: 6 }],
      ['a rating of 0', { rating: 0 }],
      ['a comment over 1000 characters', { comment: 'c'.repeat(1001) }],
    ])('rejects an edit with %s and keeps the review', async (_label, body) => {
      await editReview(PATRON, 1, body).expect(400);

      expect(lib.reviews[0]).toMatchObject({ rating: 5, comment: 'Loved it' });
    });

    it("refuses another patron's edit with 404 and changes nothing", async () => {
      await editReview(OTHER_PATRON, 1, { rating: 1 }).expect(404);

      expect(lib.reviews[0].rating).toBe(5);
    });

    it("does not let even a librarian rewrite someone else's review", async () => {
      await editReview(LIBRARIAN, 1, { rating: 1 }).expect(404);

      expect(lib.reviews[0].rating).toBe(5);
    });

    it('lets the author delete their review', async () => {
      const res = await deleteReview(PATRON, 1).expect(200);

      expect(res.body).toEqual({ id: 1 });
      expect(lib.reviews.map((r) => r.id)).toEqual([2]);
    });

    it('lets the author write again after deleting', async () => {
      await deleteReview(PATRON, 1).expect(200);

      await postReview(PATRON, { rating: 2 }).expect(201);
    });

    it("refuses another patron's delete with 404 and removes nothing", async () => {
      await deleteReview(OTHER_PATRON, 1).expect(404);

      expect(lib.reviews).toHaveLength(2);
    });

    it("lets a librarian remove anyone's review (moderation)", async () => {
      const res = await deleteReview(LIBRARIAN, 2).expect(200);

      expect(res.body).toEqual({ id: 2 });
      expect(lib.reviews.map((r) => r.id)).toEqual([1]);
    });

    it.each([
      ['edit', (who: Account) => editReview(who, 999, { rating: 5 })],
      ['delete', (who: Account) => deleteReview(who, 999)],
    ])('answers 404 when asked to %s a review that does not exist', async (_label, act) => {
      await act(PATRON).expect(404);
    });
  });
});