import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { MpesaService } from '../../src/fine-payments/mpesa.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createPrismaMock } from './prisma-mock';

export const PATRON = { id: 3, email: 'patron@example.com', role: 'PATRON' } as const;
export const OTHER_PATRON = { id: 4, email: 'other@example.com', role: 'PATRON' } as const;
export const LIBRARIAN = { id: 1, email: 'librarian@example.com', role: 'LIBRARIAN' } as const;

type Account = { id: number; email: string; role: 'PATRON' | 'LIBRARIAN' };

/** Builds a Bearer header for an account, signed with the secret the app uses in tests. */
export function bearer(account: Account, options: { secret?: string; expiresIn?: number } = {}) {
  const jwt = new JwtService({ secret: options.secret ?? process.env.JWT_SECRET });
  const token = jwt.sign(
    { sub: account.id, email: account.email, role: account.role },
    { expiresIn: options.expiresIn ?? 3600 },
  );
  return `Bearer ${token}`;
}

/**
 * Starts the whole real application (routes, guards, validation, JWT) with only two
 * parts replaced: Prisma, so no database is needed, and M-Pesa, so nothing calls Safaricom.
 */
export async function createTestApp() {
  const prisma = createPrismaMock();
  const mpesa = { stkPush: jest.fn(), stkQuery: jest.fn() };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .overrideProvider(MpesaService)
    .useValue(mpesa)
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  return { app, prisma, mpesa, server: app.getHttpServer() as App };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;