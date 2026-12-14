import * as bcrypt from 'bcrypt';
import request from 'supertest';
import {
  bearer,
  createTestApp,
  LIBRARIAN,
  PATRON,
  type TestApp,
} from './helpers/e2e-app';

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('Auth (e2e)', () => {
  let ctx: TestApp;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  describe('POST /auth/register', () => {
    const valid = { email: 'Ann@Example.com', name: 'Ann', password: 'password123' };

    beforeEach(() => {
      ctx.prisma.user.findUnique.mockResolvedValue(null);
      ctx.prisma.user.create.mockImplementation(async ({ data }: { data: object }) => ({
        id: 7,
        role: 'PATRON',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        ...data,
      }));
    });

    it('creates the account and returns a token, but never the password', async () => {
      const res = await request(ctx.server).post('/auth/register').send(valid).expect(201);

      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({ id: 7, email: 'ann@example.com', role: 'PATRON' });
      expect(JSON.stringify(res.body)).not.toContain('password');
    });

    it('lets the new token open a protected route', async () => {
      const res = await request(ctx.server).post('/auth/register').send(valid).expect(201);

      await request(ctx.server)
        .get('/')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
        .expect(200);
    });

    it('stores a bcrypt hash, not the password', async () => {
      await request(ctx.server).post('/auth/register').send(valid).expect(201);

      const { password } = ctx.prisma.user.create.mock.calls[0][0].data;
      expect(password).not.toBe(valid.password);
      expect(await bcrypt.compare(valid.password, password)).toBe(true);
    });

    it('ignores a role sent in the body, so nobody can register as a librarian', async () => {
      const res = await request(ctx.server)
        .post('/auth/register')
        .send({ ...valid, role: 'LIBRARIAN' })
        .expect(201);

      expect(Object.keys(ctx.prisma.user.create.mock.calls[0][0].data).sort()).toEqual([
        'email',
        'name',
        'password',
      ]);
      expect(res.body.user.role).toBe('PATRON');
    });

    it('refuses an email that is already registered', async () => {
      ctx.prisma.user.findUnique.mockResolvedValue({ id: 1 });

      await request(ctx.server).post('/auth/register').send(valid).expect(409);
      expect(ctx.prisma.user.create).not.toHaveBeenCalled();
    });

    it.each([
      ['an invalid email', { ...valid, email: 'not-an-email' }],
      ['a missing email', { name: 'Ann', password: 'password123' }],
      ['a password of 7 characters', { ...valid, password: 'a'.repeat(7) }],
      ['a password of 73 characters', { ...valid, password: 'a'.repeat(73) }],
      ['an empty name', { ...valid, name: '' }],
      ['a name over 100 characters', { ...valid, name: 'n'.repeat(101) }],
      ['a number as the password', { ...valid, password: 12345678 }],
      ['an empty body', {}],
    ])('rejects %s with 400, before touching the database', async (_label, body) => {
      await request(ctx.server).post('/auth/register').send(body).expect(400);

      expect(ctx.prisma.user.findUnique).not.toHaveBeenCalled();
      expect(ctx.prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('POST /auth/login', () => {
    let account: Record<string, unknown>;

    beforeAll(async () => {
      account = {
        id: 1,
        email: 'librarian@example.com',
        name: 'Lib',
        role: 'LIBRARIAN',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        password: await bcrypt.hash('password123', 4),
      };
    });

    it('returns 200 with a token for the right password, and the stored role', async () => {
      ctx.prisma.user.findUnique.mockResolvedValue(account);

      const res = await request(ctx.server)
        .post('/auth/login')
        .send({ email: 'librarian@example.com', password: 'password123' })
        .expect(200);

      expect(res.body.user).toMatchObject({ id: 1, role: 'LIBRARIAN' });
      expect(JSON.stringify(res.body)).not.toContain('"password"');
    });

    it('gives a librarian token that opens librarian routes', async () => {
      ctx.prisma.user.findUnique.mockResolvedValue(account);
      ctx.prisma.finePayment.findMany.mockResolvedValue([]);
      ctx.prisma.finePayment.count.mockResolvedValue(0);
      ctx.prisma.finePayment.aggregate.mockResolvedValue({ _sum: { amount: null } });

      const login = await request(ctx.server)
        .post('/auth/login')
        .send({ email: 'librarian@example.com', password: 'password123' })
        .expect(200);

      await request(ctx.server)
        .get('/admin/fine-payments')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);
    });

    it('answers a wrong password and an unknown email with the same 401', async () => {
      ctx.prisma.user.findUnique.mockResolvedValue(account);
      const wrongPassword = await request(ctx.server)
        .post('/auth/login')
        .send({ email: 'librarian@example.com', password: 'wrong-password' })
        .expect(401);

      ctx.prisma.user.findUnique.mockResolvedValue(null);
      const unknownEmail = await request(ctx.server)
        .post('/auth/login')
        .send({ email: 'nobody@example.com', password: 'password123' })
        .expect(401);

      expect(unknownEmail.body.message).toBe(wrongPassword.body.message);
    });

    it.each([
      ['an invalid email', { email: 'nope', password: 'password123' }],
      ['an empty password', { email: 'a@example.com', password: '' }],
      ['an empty body', {}],
    ])('rejects %s with 400', async (_label, body) => {
      await request(ctx.server).post('/auth/login').send(body).expect(400);
      expect(ctx.prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('slows down password guessing: the 6th attempt in a minute gets 429', async () => {
      ctx.prisma.user.findUnique.mockResolvedValue(null);
      const attempt = () =>
        request(ctx.server)
          .post('/auth/login')
          .send({ email: 'nobody@example.com', password: 'guess-guess' });

      for (let i = 0; i < 5; i += 1) {
        await attempt().expect(401);
      }
      await attempt().expect(429);
    });
  });

  describe('tokens', () => {
    const open = (authorization?: string) => {
      const req = request(ctx.server).get('/');
      return authorization ? req.set('Authorization', authorization) : req;
    };

    it('lets a valid token in', async () => {
      await open(bearer(PATRON)).expect(200);
    });

    it.each([
      ['no Authorization header', undefined],
      ['a token that is not a JWT', 'Bearer garbage'],
      ['an empty bearer token', 'Bearer '],
      ['the wrong scheme', 'Basic dXNlcjpwYXNz'],
    ])('rejects %s with 401', async (_label, header) => {
      await open(header).expect(401);
    });

    it('rejects a token signed with a different secret', async () => {
      await open(bearer(PATRON, { secret: 'some-other-secret' })).expect(401);
    });

    it('rejects an expired token', async () => {
      await open(bearer(PATRON, { expiresIn: -10 })).expect(401);
    });

    it('rejects an unsigned token ("alg":"none"), a classic forgery', async () => {
      const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
        sub: 1,
        email: 'librarian@example.com',
        role: 'LIBRARIAN',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })}.`;

      await open(`Bearer ${forged}`).expect(401);
    });

    it('does not let a forged librarian token reach a librarian route', async () => {
      await request(ctx.server)
        .get('/admin/fine-payments')
        .set('Authorization', bearer(LIBRARIAN, { secret: 'attacker-secret' }))
        .expect(401);
    });

    it('does not let a patron change their role by editing the token body', async () => {
      const [header, , signature] = bearer(PATRON).replace('Bearer ', '').split('.');
      const edited = `${header}.${b64url({
        sub: PATRON.id,
        email: PATRON.email,
        role: 'LIBRARIAN',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })}.${signature}`;

      await request(ctx.server)
        .get('/admin/fine-payments')
        .set('Authorization', `Bearer ${edited}`)
        .expect(401);
    });
  });
});