import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  /** Answers "is the process up?" and nothing more. It must not query the database. */
  getHealth() {
    return { status: 'ok' as const };
  }
}