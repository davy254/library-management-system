import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BorrowStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';

const bookSummary = {
  select: { id: true, title: true, author: true },
} as const;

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
}