import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { BorrowStatus, Prisma } from '../generated/prisma/client';
import type { BorrowRequest } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FINE_RATE_PER_DAY, LOAN_PERIOD_DAYS } from './borrow-policy';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { UpdateBorrowRequestDto } from './dto/update-borrow-request.dto';
import { calculateFine } from './fine-calculator';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const bookSummary = {
  select: { id: true, title: true, author: true },
} as const;

const adminInclude = {
  book: bookSummary,
  user: { select: { id: true, name: true, email: true } },
} as const;

const TRANSITIONS: Record<BorrowStatus, readonly BorrowStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['RETURNED'],
  REJECTED: [],
  RETURNED: [],
};

interface FindAllParams {
  status?: BorrowStatus;
  overdue: boolean;
  page: number;
  limit: number;
}

function withOverdue<
  T extends { status: BorrowStatus; dueDate: Date | null },
>(request: T) {
  return {
    ...request,
    isOverdue:
      request.status === BorrowStatus.APPROVED &&
      request.dueDate !== null &&
      request.dueDate.getTime() < Date.now(),
  };
}

@Injectable()
export class BorrowRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: number, dto: CreateBorrowRequestDto) {
    const book = await this.prisma.book.findUnique({
      where: { id: dto.bookId },
    });
    if (!book) {
      throw new NotFoundException(`Book ${dto.bookId} not found`);
    }

    const active = await this.prisma.borrowRequest.findFirst({
      where: {
        userId,
        bookId: dto.bookId,
        status: { in: [BorrowStatus.PENDING, BorrowStatus.APPROVED] },
      },
    });
    if (active) {
      throw new ConflictException(
        active.status === BorrowStatus.PENDING
          ? 'You already have a pending request for this book'
          : 'You are already borrowing this book',
      );
    }

    const request = await this.prisma.borrowRequest.create({
      data: { userId, bookId: dto.bookId, note: dto.note },
      include: { book: bookSummary },
    });

    return withOverdue(request);
  }

  async findMine(userId: number) {
    const requests = await this.prisma.borrowRequest.findMany({
      where: { userId },
      include: { book: bookSummary },
      orderBy: { requestedAt: 'desc' },
    });

    return requests.map(withOverdue);
  }

  async findAll({ status, overdue, page, limit }: FindAllParams) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));

    const where: Prisma.BorrowRequestWhereInput = {};
    if (status) {
      where.status = status;
    }
    if (overdue) {
      where.status = BorrowStatus.APPROVED;
      where.dueDate = { lt: new Date() };
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.borrowRequest.findMany({
        where,
        include: adminInclude,
        orderBy: {
          requestedAt: status === BorrowStatus.PENDING ? 'asc' : 'desc',
        },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.borrowRequest.count({ where }),
    ]);

    return {
      data: data.map(withOverdue),
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  async updateStatus(id: number, dto: UpdateBorrowRequestDto) {
    const existing = await this.prisma.borrowRequest.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Borrow request ${id} not found`);
    }

    if (!TRANSITIONS[existing.status].includes(dto.status)) {
      throw new ConflictException(
        `A ${existing.status} request cannot be changed to ${dto.status}`,
      );
    }

    const changes = this.buildChanges(existing, dto, new Date());

    await this.prisma.$transaction(async (tx) => {
      if (dto.status === BorrowStatus.APPROVED) {
        // Lock the book row so two approvals for the same book run one at a time.
        await tx.$queryRaw`SELECT id FROM "Book" WHERE id = ${existing.bookId} FOR UPDATE`;

        const book = await tx.book.findUniqueOrThrow({
          where: { id: existing.bookId },
        });
        const onLoan = await tx.borrowRequest.count({
          where: { bookId: existing.bookId, status: BorrowStatus.APPROVED },
        });
        if (onLoan >= book.totalCopies) {
          throw new ConflictException(
            `No copies of "${book.title}" are available (${onLoan} of ${book.totalCopies} on loan)`,
          );
        }
      }

      const result = await tx.borrowRequest.updateMany({
        where: { id, status: existing.status },
        data: changes,
      });
      if (result.count === 0) {
        throw new ConflictException(
          'This request was changed by someone else. Refresh and try again.',
        );
      }
    });

    const updated = await this.prisma.borrowRequest.findUniqueOrThrow({
      where: { id },
      include: adminInclude,
    });
    return withOverdue(updated);
  }

  private buildChanges(
    existing: BorrowRequest,
    dto: UpdateBorrowRequestDto,
    now: Date,
  ): Prisma.BorrowRequestUpdateManyMutationInput {
    const decisionNote = dto.decisionNote ?? existing.decisionNote;

    switch (dto.status) {
      case 'APPROVED':
        return {
          status: BorrowStatus.APPROVED,
          decidedAt: now,
          dueDate: new Date(now.getTime() + LOAN_PERIOD_DAYS * MS_PER_DAY),
          decisionNote,
        };
      case 'REJECTED':
        return {
          status: BorrowStatus.REJECTED,
          decidedAt: now,
          decisionNote,
        };
      case 'RETURNED': {
        if (!existing.dueDate) {
          throw new InternalServerErrorException(
            'An approved request is missing its due date',
          );
        }
        return {
          status: BorrowStatus.RETURNED,
          returnedAt: now,
          fineAmount: calculateFine(existing.dueDate, now, FINE_RATE_PER_DAY),
          decisionNote,
        };
      }
    }
  }
}