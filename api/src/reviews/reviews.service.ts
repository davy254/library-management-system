import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/current-user.decorator';
import { BorrowStatus, Prisma, Role } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';

const reviewSelect = {
  id: true,
  rating: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
  bookId: true,
  user: { select: { id: true, name: true } },
} as const;

export interface RatingSummary {
  average: number | null;
  count: number;
}

export interface RatingBreakdown extends RatingSummary {
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

const roundToOneDecimal = (value: number) => Math.round(value * 10) / 10;

function normalizeComment(comment?: string): string | null {
  const text = comment?.trim();
  return text ? text : null;
}

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async findForBook(bookId: number, page: number, limit: number) {
    await this.ensureBookExists(bookId);

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));

    const [data, summary] = await Promise.all([
      this.prisma.review.findMany({
        where: { bookId },
        select: reviewSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.getBreakdown(bookId),
    ]);

    return {
      data,
      meta: {
        total: summary.count,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(summary.count / safeLimit),
      },
      summary,
    };
  }

  async findMine(bookId: number, userId: number) {
    await this.ensureBookExists(bookId);

    const [review, returned] = await Promise.all([
      this.prisma.review.findUnique({
        where: { bookId_userId: { bookId, userId } },
        select: reviewSelect,
      }),
      this.hasReturnedBook(userId, bookId),
    ]);

    return { eligible: returned || review !== null, review };
  }

  async create(bookId: number, user: AuthUser, dto: CreateReviewDto) {
    await this.ensureBookExists(bookId);

    if (!(await this.hasReturnedBook(user.id, bookId))) {
      throw new ForbiddenException(
        'You can review a book after you have borrowed and returned it',
      );
    }

    const existing = await this.prisma.review.findUnique({
      where: { bookId_userId: { bookId, userId: user.id } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'You have already reviewed this book. Edit your review instead.',
      );
    }

    try {
      return await this.prisma.review.create({
        data: {
          bookId,
          userId: user.id,
          rating: dto.rating,
          comment: normalizeComment(dto.comment),
        },
        select: reviewSelect,
      });
    } catch (error) {
      // Two requests can pass the check above together; the unique constraint settles it.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'You have already reviewed this book. Edit your review instead.',
        );
      }
      throw error;
    }
  }

  async update(id: number, user: AuthUser, dto: UpdateReviewDto) {
    const existing = await this.prisma.review.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Review ${id} not found`);
    }
    if (dto.rating === undefined && dto.comment === undefined) {
      throw new BadRequestException('Provide a rating or a comment to update');
    }

    return this.prisma.review.update({
      where: { id },
      data: {
        rating: dto.rating,
        comment:
          dto.comment === undefined ? undefined : normalizeComment(dto.comment),
      },
      select: reviewSelect,
    });
  }

  async remove(id: number, user: AuthUser) {
    const review = await this.prisma.review.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });

    if (!review || (review.userId !== user.id && user.role !== Role.LIBRARIAN)) {
      throw new NotFoundException(`Review ${id} not found`);
    }

    await this.prisma.review.delete({ where: { id } });
    return { id };
  }

  /** Average and count for many books at once, used by the catalog list. */
  async summariesForBooks(bookIds: number[]): Promise<Map<number, RatingSummary>> {
    if (bookIds.length === 0) {
      return new Map();
    }

    const grouped = await this.prisma.review.groupBy({
      by: ['bookId'],
      where: { bookId: { in: bookIds } },
      _avg: { rating: true },
      _count: { rating: true },
    });

    return new Map(
      grouped.map((row) => [
        row.bookId,
        {
          average:
            row._avg.rating === null ? null : roundToOneDecimal(row._avg.rating),
          count: row._count.rating,
        },
      ]),
    );
  }

  private async getBreakdown(bookId: number): Promise<RatingBreakdown> {
    const grouped = await this.prisma.review.groupBy({
      by: ['rating'],
      where: { bookId },
      _count: { rating: true },
    });

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let count = 0;
    let sum = 0;

    for (const row of grouped) {
      const n = row._count.rating;
      distribution[row.rating as keyof typeof distribution] = n;
      count += n;
      sum += row.rating * n;
    }

    return {
      average: count > 0 ? roundToOneDecimal(sum / count) : null,
      count,
      distribution,
    };
  }

  private async hasReturnedBook(userId: number, bookId: number) {
    const loan = await this.prisma.borrowRequest.findFirst({
      where: { userId, bookId, status: BorrowStatus.RETURNED },
      select: { id: true },
    });
    return loan !== null;
  }

  private async ensureBookExists(bookId: number) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });
    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }
  }
}