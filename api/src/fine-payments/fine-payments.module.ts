import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { FinePaymentsController } from './fine-payments.controller';
import { FinePaymentsService } from './fine-payments.service';
import { MpesaService } from './mpesa.service';

@Module({
  imports: [PrismaModule],
  controllers: [FinePaymentsController],
  providers: [FinePaymentsService, MpesaService],
})
export class FinePaymentsModule {}