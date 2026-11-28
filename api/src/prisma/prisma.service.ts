import 'dotenv/config';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL!,
         ssl: { rejectUnauthorized: false },
      }),
      transactionOptions: {
        maxWait: 10000,   // 10s to acquire a tx connection (default: 2s)
        timeout: 15000,   // 15s max tx run time (default: 5s)
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }
}