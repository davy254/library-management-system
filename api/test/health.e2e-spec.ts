import request from 'supertest';
import { bearer, createTestApp, PATRON, type TestApp } from './helpers/e2e-app';
import { databaseCalls } from './helpers/mock-calls';

describe('Health check (e2e)', () => {
  let ctx: TestApp;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  it('answers 200 {"status":"ok"} with no login', async () => {
    const res = await request(ctx.server).get('/health').expect(200);

    expect(res.body).toEqual({ status: 'ok' });
  });

  it('never touches the database, so a database outage cannot make the app look dead', async () => {
    await request(ctx.server).get('/health').expect(200);

    expect(databaseCalls(ctx.prisma)).toBe(0);
  });

  it('ignores a bad token instead of answering 401', async () => {
    await request(ctx.server)
      .get('/health')
      .set('Authorization', 'Bearer garbage')
      .expect(200);
  });

  it('is read-only: POST is not a route', async () => {
    await request(ctx.server)
      .post('/health')
      .set('Authorization', bearer(PATRON))
      .expect(404);
  });
});