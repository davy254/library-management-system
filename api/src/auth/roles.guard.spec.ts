import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../generated/prisma/enums';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';

// Tiny pretend controllers, so the real decorator and the real Reflector are exercised.
class OpenController {
  list() {}
}

class LibrarianOnlyController {
  @Roles(Role.LIBRARIAN)
  remove() {}
}

class SharedController {
  @Roles(Role.PATRON, Role.LIBRARIAN)
  list() {}
}

@Roles(Role.LIBRARIAN)
class AdminController {
  list() {}

  @Roles(Role.PATRON, Role.LIBRARIAN)
  publicList() {}
}

function contextFor(
  controller: new () => object,
  method: string,
  user?: { role: Role },
): ExecutionContext {
  const handler = (controller.prototype as Record<string, unknown>)[method];
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

const patron = { role: Role.PATRON };
const librarian = { role: Role.LIBRARIAN };

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  describe('a route with no @Roles', () => {
    it('lets a patron in', () => {
      expect(guard.canActivate(contextFor(OpenController, 'list', patron))).toBe(true);
    });

    it('lets a request with no user in (authentication is a separate guard)', () => {
      expect(guard.canActivate(contextFor(OpenController, 'list'))).toBe(true);
    });
  });

  describe('a librarian-only route', () => {
    it('lets a librarian in', () => {
      expect(
        guard.canActivate(contextFor(LibrarianOnlyController, 'remove', librarian)),
      ).toBe(true);
    });

    it('blocks a patron', () => {
      expect(
        guard.canActivate(contextFor(LibrarianOnlyController, 'remove', patron)),
      ).toBe(false);
    });

    it('blocks a request with no user, even if the guards are in the wrong order', () => {
      expect(guard.canActivate(contextFor(LibrarianOnlyController, 'remove'))).toBe(
        false,
      );
    });

    it('blocks a user whose role is missing or unknown', () => {
      expect(
        guard.canActivate(
          contextFor(LibrarianOnlyController, 'remove', { role: 'ADMIN' as Role }),
        ),
      ).toBe(false);
    });
  });

  describe('a route that allows several roles', () => {
    it.each([
      ['patron', patron],
      ['librarian', librarian],
    ])('lets a %s in', (_label, user) => {
      expect(guard.canActivate(contextFor(SharedController, 'list', user))).toBe(true);
    });
  });

  describe('class-level and method-level @Roles', () => {
    it('applies the class-level rule to methods that have none of their own', () => {
      expect(guard.canActivate(contextFor(AdminController, 'list', patron))).toBe(false);
      expect(guard.canActivate(contextFor(AdminController, 'list', librarian))).toBe(
        true,
      );
    });

    it('lets a method-level rule override the class-level one', () => {
      expect(guard.canActivate(contextFor(AdminController, 'publicList', patron))).toBe(
        true,
      );
    });
  });
});