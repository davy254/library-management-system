import type { PrismaMock } from './prisma-mock';

type MockFn = { mockClear: () => void; mock: { calls: unknown[] } };

const isMock = (value: unknown): value is MockFn =>
  typeof value === 'function' && 'mock' in value;

/** Every jest.fn() on the Prisma mock, models and $queryRaw / $transaction alike. */
function allMocks(prisma: PrismaMock): MockFn[] {
  return Object.values(prisma).flatMap((entry) =>
    isMock(entry) ? [entry] : Object.values(entry).filter(isMock),
  );
}

/** Forgets recorded calls but keeps what each mock was told to return. */
export function clearCalls(prisma: PrismaMock) {
  allMocks(prisma).forEach((fn) => fn.mockClear());
}

/** How many times the application has talked to the (mock) database. */
export function databaseCalls(prisma: PrismaMock) {
  return allMocks(prisma).reduce((total, fn) => total + fn.mock.calls.length, 0);
}