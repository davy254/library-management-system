import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import request from 'supertest';
import {
  bearer,
  createTestApp,
  LIBRARIAN,
  PATRON,
  type TestApp,
} from './helpers/e2e-app';
import { clearCalls, databaseCalls } from './helpers/mock-calls';

type Access = 'public' | 'login' | 'librarian';
type Method = 'get' | 'post' | 'patch' | 'delete';

interface RouteRule {
  method: Method;
  path: string;
  access: Access;
}

const route = (method: Method, path: string, access: Access): RouteRule => ({
  method,
  path,
  access,
});

/**
 * Every route of the API and who may call it. This table is the specification: the
 * completeness test below fails if a route exists that is not listed here.
 */
const ROUTES: RouteRule[] = [
  // Open to everyone
  route('post', '/auth/register', 'public'),
  route('post', '/auth/login', 'public'),
  route('get', '/books', 'public'),
  route('get', '/books/:id', 'public'),
  route('get', '/genres', 'public'),
  route('get', '/genres/:id', 'public'),
  route('get', '/spaces', 'public'),
  route('get', '/books/:bookId/reviews', 'public'),
  route('post', '/fine-payments/callback/:secret', 'public'), // protected by its own secret
  route('get', '/health', 'public'),

  // Any logged-in user
  route('get', '/', 'login'),
  route('get', '/users/profile', 'login'),
  route('post', '/borrow-requests', 'login'),
  route('get', '/borrow-requests/mine', 'login'),
  route('post', '/bookings', 'login'),
  route('get', '/bookings/mine', 'login'),
  route('patch', '/bookings/:id/cancel', 'login'),
  route('post', '/fine-payments', 'login'),
  route('get', '/fine-payments/:id', 'login'),
  route('get', '/books/:bookId/reviews/mine', 'login'),
  route('post', '/books/:bookId/reviews', 'login'),
  route('patch', '/reviews/:id', 'login'),
  route('delete', '/reviews/:id', 'login'),

  // Librarians only
  route('post', '/books', 'librarian'),
  route('patch', '/books/:id', 'librarian'),
  route('delete', '/books/:id', 'librarian'),
  route('post', '/genres', 'librarian'),
  route('patch', '/genres/:id', 'librarian'),
  route('delete', '/genres/:id', 'librarian'),
  route('get', '/admin/borrow-requests', 'librarian'),
  route('patch', '/admin/borrow-requests/:id', 'librarian'),
  route('get', '/admin/bookings', 'librarian'),
  route('get', '/admin/fine-payments', 'librarian'),
];

const concrete = (path: string) => path.replace(/:\w+/g, '1');
const label = (r: RouteRule) => `${r.method.toUpperCase()} ${r.path}`;
const where = (access: Access) => ROUTES.filter((r) => r.access === access);

/** Paths the app really registers, read from the controllers' own decorators. */
function registeredRoutes(ctx: TestApp): string[] {
  const names = new Map<number, string>([
    [RequestMethod.GET, 'GET'],
    [RequestMethod.POST, 'POST'],
    [RequestMethod.PATCH, 'PATCH'],
    [RequestMethod.DELETE, 'DELETE'],
    [RequestMethod.PUT, 'PUT'],
  ]);
  const join = (...parts: string[]) =>
    '/' + parts.map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');

  const found: string[] = [];
  for (const nestModule of ctx.app.get(ModulesContainer).values()) {
    for (const { metatype } of nestModule.controllers.values()) {
      if (!metatype) continue;
      const base: string = Reflect.getMetadata(PATH_METADATA, metatype) ?? '/';
      for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
        const handler = (metatype.prototype as Record<string, unknown>)[name];
        if (typeof handler !== 'function') continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) continue;
        const sub: string = Reflect.getMetadata(PATH_METADATA, handler) ?? '/';
        found.push(`${names.get(method) ?? method} ${join(base, sub)}`);
      }
    }
  }
  return found;
}

describe('Role checks on every route (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(() => {
    clearCalls(ctx.prisma);
  });

  const call = (r: RouteRule, authorization?: string) => {
    const req = request(ctx.server)[r.method](concrete(r.path));
    return authorization ? req.set('Authorization', authorization) : req;
  };

  const notBlocked = (status: number) => status !== 401 && status !== 403;

  it('lists every route the API has, so none escapes the checks below', () => {
    const listed = ROUTES.map((r) => `${r.method.toUpperCase()} ${r.path}`).sort();

    expect(registeredRoutes(ctx).sort()).toEqual(listed);
  });

  describe('librarian-only routes', () => {
    it.each(where('librarian').map((r) => [label(r), r] as const))(
      '%s: a visitor gets 401',
      async (_name, r) => {
        const res = await call(r);

        expect(res.status).toBe(401);
        expect(databaseCalls(ctx.prisma)).toBe(0);
      },
    );

    it.each(where('librarian').map((r) => [label(r), r] as const))(
      '%s: a patron gets 403 and the database is never touched',
      async (_name, r) => {
        const res = await call(r, bearer(PATRON));

        expect(res.status).toBe(403);
        expect(databaseCalls(ctx.prisma)).toBe(0);
      },
    );

    it.each(where('librarian').map((r) => [label(r), r] as const))(
      '%s: a librarian is let through',
      async (_name, r) => {
        const res = await call(r, bearer(LIBRARIAN));

        expect(notBlocked(res.status)).toBe(true);
      },
    );
  });

  describe('routes for any logged-in user', () => {
    it.each(where('login').map((r) => [label(r), r] as const))(
      '%s: a visitor gets 401',
      async (_name, r) => {
        const res = await call(r);

        expect(res.status).toBe(401);
        expect(databaseCalls(ctx.prisma)).toBe(0);
      },
    );

    it.each(where('login').map((r) => [label(r), r] as const))(
      '%s: a patron is let through',
      async (_name, r) => {
        expect(notBlocked((await call(r, bearer(PATRON))).status)).toBe(true);
      },
    );

    it.each(where('login').map((r) => [label(r), r] as const))(
      '%s: a librarian is let through too',
      async (_name, r) => {
        expect(notBlocked((await call(r, bearer(LIBRARIAN))).status)).toBe(true);
      },
    );
  });

  describe('public routes', () => {
    it.each(where('public').map((r) => [label(r), r] as const))(
      '%s: needs no login',
      async (_name, r) => {
        const res = await call(r);

        expect(res.status).not.toBe(401);
      },
    );
  });
});