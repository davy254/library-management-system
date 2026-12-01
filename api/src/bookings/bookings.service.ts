import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus, Prisma, Role } from '../generated/prisma/client';
import type { AuthUser } from '../auth/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { getBookingWindowError, libraryDayRange } from './booking-rules';
import { CreateBookingDto } from './dto/create-booking.dto';


const bookingInclude = {
  space: { select: { id: true, name: true, capacity: true } },
} as const;

const adminBookingInclude = {
  space: { select: { id: true, name: true, capacity: true } },
  user: { select: { id: true, name: true, email: true } },
} as const;

interface FindAllParams {
  spaceId?: number;
  status?: BookingStatus;
  date?: string;
  upcoming: boolean;
  page: number;
  limit: number;
}

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  listSpaces() {
    return this.prisma.space.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(userId: number, dto: CreateBookingDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    const windowError = getBookingWindowError(startsAt, endsAt, new Date());
    if (windowError) {
      throw new BadRequestException(windowError);
    }

    return this.prisma.$transaction(async (tx) => {
      // Lock the space so two simultaneous bookings for it run one at a time.
      const locked = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "Space"
        WHERE id = ${dto.spaceId} AND "isActive" = true
        FOR UPDATE`;
      if (locked.length === 0) {
        throw new NotFoundException(`Space ${dto.spaceId} not found`);
      }

      const clash = await tx.booking.findFirst({
        where: {
          spaceId: dto.spaceId,
          status: BookingStatus.CONFIRMED,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      });
      if (clash) {
        throw new ConflictException(
          'This space is already booked for part of that time. Choose another time or space.',
        );
      }

      return tx.booking.create({
        data: { spaceId: dto.spaceId, userId, startsAt, endsAt },
        include: bookingInclude,
      });
    });
  }

  findMine(userId: number) {
    return this.prisma.booking.findMany({
      where: { userId },
      include: bookingInclude,
      orderBy: { startsAt: 'desc' },
    });
  }

    async findAll({ spaceId, status, date, upcoming, page, limit }: FindAllParams) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));

    const conditions: Prisma.BookingWhereInput[] = [];

    if (spaceId) {
      conditions.push({ spaceId });
    }
    if (status) {
      conditions.push({ status });
    }
    if (date) {
      const range = libraryDayRange(date);
      if (!range) {
        throw new BadRequestException(
          'date must be a real calendar date in the form YYYY-MM-DD',
        );
      }
      conditions.push({
        startsAt: { lt: range.end },
        endsAt: { gt: range.start },
      });
    }
    if (upcoming) {
      conditions.push({
        status: BookingStatus.CONFIRMED,
        endsAt: { gt: new Date() },
      });
    }

    const where: Prisma.BookingWhereInput = { AND: conditions };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where,
        include: adminBookingInclude,
        orderBy: { startsAt: date || upcoming ? 'asc' : 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  async cancel(id: number, user: AuthUser) {
    const booking = await this.prisma.booking.findUnique({ where: { id } });

    if (!booking || (booking.userId !== user.id && user.role !== Role.LIBRARIAN)) {
      throw new NotFoundException(`Booking ${id} not found`);
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new ConflictException('This booking is already cancelled');
    }
    if (booking.endsAt.getTime() <= Date.now()) {
      throw new ConflictException('A booking that has already ended cannot be cancelled');
    }

    const result = await this.prisma.booking.updateMany({
      where: { id, status: BookingStatus.CONFIRMED },
      data: { status: BookingStatus.CANCELLED },
    });
    if (result.count === 0) {
      throw new ConflictException('This booking was changed by someone else. Refresh and try again.');
    }

    return this.prisma.booking.findUniqueOrThrow({
      where: { id },
      include: bookingInclude,
    });
  }
}