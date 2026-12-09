import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { ReviewsService, type RatingSummary } from '../reviews/reviews.service';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';

interface FindAllParams {
  genreId?: number;
  search?: string;
  page: number;
  limit: number;
}

function withRating<T extends { id: number }>(book: T, summary?: RatingSummary) {
  return {
    ...book,
    ratingAverage: summary?.average ?? null,
    ratingCount: summary?.count ?? 0,
  };
}

@Injectable()
export class BooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reviews: ReviewsService,
  ) {}

  async create(dto: CreateBookDto) {
    await this.ensureGenreExists(dto.genreId);
    if (dto.isbn) {
      await this.ensureIsbnIsFree(dto.isbn);
    }
    return this.prisma.book.create({
      data: dto,
      include: { genre: true },
    });
  }

  async findAll({ genreId, search, page, limit }: FindAllParams) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));

    const where: Prisma.BookWhereInput = {};

    if (genreId) {
      where.genreId = genreId;
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { author: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        where,
        include: { genre: true },
        orderBy: { title: 'asc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.book.count({ where }),
    ]);

    const summaries = await this.reviews.summariesForBooks(
      data.map((book) => book.id),
    );

    return {
      data: data.map((book) => withRating(book, summaries.get(book.id))),
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  async findOne(id: number) {
    const book = await this.getBookOrThrow(id);
    const summaries = await this.reviews.summariesForBooks([id]);
    return withRating(book, summaries.get(id));
  }

  async update(id: number, dto: UpdateBookDto) {
    await this.getBookOrThrow(id);
    if (dto.genreId) {
      await this.ensureGenreExists(dto.genreId);
    }
    if (dto.isbn) {
      await this.ensureIsbnIsFree(dto.isbn, id);
    }
    return this.prisma.book.update({
      where: { id },
      data: dto,
      include: { genre: true },
    });
  }

  async remove(id: number) {
    await this.getBookOrThrow(id);

    const loans = await this.prisma.borrowRequest.count({
      where: { bookId: id },
    });
    if (loans > 0) {
      throw new ConflictException(
        `Cannot delete a book with borrow history (${loans} request(s) on record)`,
      );
    }

    return this.prisma.book.delete({ where: { id } });
  }

  private async getBookOrThrow(id: number) {
    const book = await this.prisma.book.findUnique({
      where: { id },
      include: { genre: true },
    });
    if (!book) {
      throw new NotFoundException(`Book ${id} not found`);
    }
    return book;
  }

  private async ensureGenreExists(genreId: number) {
    const genre = await this.prisma.genre.findUnique({
      where: { id: genreId },
    });
    if (!genre) {
      throw new NotFoundException(`Genre ${genreId} not found`);
    }
  }

  private async ensureIsbnIsFree(isbn: string, ignoreId?: number) {
    const existing = await this.prisma.book.findUnique({ where: { isbn } });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(`A book with ISBN ${isbn} already exists`);
    }
  }
}