import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseEnumPipe,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { FinePaymentStatus, Role } from '../generated/prisma/client';
import { FinePaymentsService } from './fine-payments.service';

@Controller('admin/fine-payments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.LIBRARIAN)
export class AdminFinePaymentsController {
  constructor(private readonly service: FinePaymentsService) {}

  @Get()
  findAll(
    @Query('status', new ParseEnumPipe(FinePaymentStatus, { optional: true }))
    status: FinePaymentStatus | undefined,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    return this.service.findAll({ status, page, limit });
  }
}