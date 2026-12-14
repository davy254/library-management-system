import request from 'supertest';
import { bearer, createTestApp, PATRON, type TestApp } from './helpers/e2e-app';

describe('App (e2e)', () => {
  let ctx: TestApp;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  it('starts with the real modules, without a database', () => {
    expect(ctx.app).toBeDefined();
  });

  it('GET / needs a login', () => {
    return request(ctx.server).get('/').expect(401);
  });

  it('GET / greets a logged-in user', () => {
    return request(ctx.server)
      .get('/')
      .set('Authorization', bearer(PATRON))
      .expect(200)
      .expect('Hello World!');
  });

  it('answers an unknown route with 404', () => {
    return request(ctx.server).get('/no-such-route').expect(404);
  });
});