import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import {
  asPrisma,
  createPrismaMock,
  type PrismaMock,
} from '../../test/helpers/prisma-mock';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let prisma: PrismaMock;
  let jwt: { signAsync: jest.Mock };
  let service: AuthService;

  beforeEach(() => {
    prisma = createPrismaMock();
    jwt = { signAsync: jest.fn().mockResolvedValue('signed.jwt.token') };
    service = new AuthService(asPrisma(prisma), jwt as unknown as JwtService);
  });

  describe('register', () => {
    const dto = { email: 'Ann@Example.com', name: 'Ann', password: 'password123' };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockImplementation(
        async ({ data }: { data: Record<string, unknown> }) => ({
          id: 7,
          role: 'PATRON',
          createdAt: new Date('2026-12-01T00:00:00Z'),
          ...data,
        }),
      );
    });

    const savedData = () => prisma.user.create.mock.calls[0][0].data;

    it('saves the email in lower case, so one address cannot register twice', async () => {
      await service.register(dto);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'ann@example.com' },
      });
      expect(savedData().email).toBe('ann@example.com');
    });

    it('stores a bcrypt hash and never the plain password', async () => {
      await service.register(dto);

      expect(savedData().password).not.toBe(dto.password);
      expect(await bcrypt.compare(dto.password, savedData().password)).toBe(true);
    });

    it('never sets a role, even if the caller sends one', async () => {
      await service.register({ ...dto, role: 'LIBRARIAN' } as never);

      expect(savedData()).not.toHaveProperty('role');
    });

    it('returns a token and the user without the password hash', async () => {
      const result = await service.register(dto);

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.user).toMatchObject({
        id: 7,
        email: 'ann@example.com',
        name: 'Ann',
        role: 'PATRON',
      });
      expect(result.user).not.toHaveProperty('password');
    });

    it('signs a token that carries the id, email and role', async () => {
      await service.register(dto);

      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: 7,
        email: 'ann@example.com',
        role: 'PATRON',
      });
    });

    it('rejects an email that is already registered, without creating anything', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 1, email: 'ann@example.com' });

      await expect(service.register(dto)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    let account: Record<string, unknown>;

    beforeAll(async () => {
      account = {
        id: 7,
        email: 'ann@example.com',
        name: 'Ann',
        role: 'LIBRARIAN',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        password: await bcrypt.hash('password123', 4),
      };
    });

    it('returns a token and the user without the password hash', async () => {
      prisma.user.findUnique.mockResolvedValue(account);

      const result = await service.login({
        email: 'ann@example.com',
        password: 'password123',
      });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.user).toMatchObject({ id: 7, role: 'LIBRARIAN' });
      expect(result.user).not.toHaveProperty('password');
    });

    it('puts the stored role into the token', async () => {
      prisma.user.findUnique.mockResolvedValue(account);

      await service.login({ email: 'ann@example.com', password: 'password123' });

      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: 7,
        email: 'ann@example.com',
        role: 'LIBRARIAN',
      });
    });

    it('looks the account up by lower-cased email', async () => {
      prisma.user.findUnique.mockResolvedValue(account);

      await service.login({ email: 'ANN@Example.com', password: 'password123' });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'ann@example.com' },
      });
    });

    it('rejects a wrong password and issues no token', async () => {
      prisma.user.findUnique.mockResolvedValue(account);

      await expect(
        service.login({ email: 'ann@example.com', password: 'wrong-password' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('gives the same error for an unknown email as for a wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue(account);
      const wrongPassword = await service
        .login({ email: 'ann@example.com', password: 'wrong-password' })
        .catch((error: Error) => error);

      prisma.user.findUnique.mockResolvedValue(null);
      const unknownEmail = await service
        .login({ email: 'nobody@example.com', password: 'password123' })
        .catch((error: Error) => error);

      expect(unknownEmail).toBeInstanceOf(UnauthorizedException);
      expect((unknownEmail as Error).message).toBe((wrongPassword as Error).message);
    });
  });
});