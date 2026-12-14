import type { PrismaService } from '../../src/prisma/prisma.service';

function createModelMock() {
  return {
    findUnique: jest.fn(),
    findUniqueOrThrow: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    aggregate: jest.fn(),
    groupBy: jest.fn(),
  };
}

/**
 * A stand-in for PrismaService. Every query method is a jest.fn(), so a test decides
 * what each query returns and can check which queries ran and with what arguments.
 */
export function createPrismaMock() {
  const prisma = {
    user: createModelMock(),
    genre: createModelMock(),
    book: createModelMock(),
    review: createModelMock(),
    borrowRequest: createModelMock(),
    space: createModelMock(),
    booking: createModelMock(),
    finePayment: createModelMock(),
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  // Interactive transactions run their callback against this same mock, so the code
  // inside a transaction can be tested like any other code.
  prisma.$transaction.mockImplementation(async (work: unknown) =>
    typeof work === 'function'
      ? work(prisma)
      : Promise.all(work as Promise<unknown>[]),
  );

  return prisma;
}

export type PrismaMock = ReturnType<typeof createPrismaMock>;

export const asPrisma = (mock: PrismaMock) => mock as unknown as PrismaService;