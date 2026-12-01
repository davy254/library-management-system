import { timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StartFinePaymentDto } from './dto/start-fine-payment.dto';
import { FinePaymentsService } from './fine-payments.service';

function secretMatches(given: string): boolean {
  const expected = process.env.MPESA_CALLBACK_SECRET ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return expected.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

@Controller('fine-payments')
export class FinePaymentsController {
  constructor(private readonly service: FinePaymentsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  start(@Req() req: { user: { id: number } }, @Body() dto: StartFinePaymentDto) {
    return this.service.start(req.user.id, dto.borrowRequestId, dto.phone);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  status(
    @Req() req: { user: { id: number } },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.getStatus(req.user.id, id);
  }

  // Called by Safaricom, so there is no JWT. The secret in the URL is the check.
  @Post('callback/:secret')
  @HttpCode(200)
  async callback(@Param('secret') secret: string, @Body() body: unknown) {
    if (!secretMatches(secret)) {
      throw new NotFoundException();
    }
    try {
      await this.service.handleCallback(body as never);
    } catch (error) {
      console.error('M-Pesa callback failed', error);
    }
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }
}