import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { FinePaymentsController } from './fine-payments.controller';
import { FinePaymentsService } from './fine-payments.service';
import { MpesaService } from './mpesa.service';
import { AdminFinePaymentsController } from './admin-fine-payments.controller';


@Module({
  imports: [PrismaModule],
  controllers: [FinePaymentsController, AdminFinePaymentsController],
  providers: [FinePaymentsService, MpesaService],
})
export class FinePaymentsModule {}