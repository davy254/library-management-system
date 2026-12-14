import { INestApplication, ValidationPipe } from '@nestjs/common';

/**
 * Settings that every running copy of the API needs. main.ts and the e2e tests both
 * call this, so the tests exercise the same validation rules as production.
 */
export function configureApp(app: INestApplication) {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  app.enableCors();
}