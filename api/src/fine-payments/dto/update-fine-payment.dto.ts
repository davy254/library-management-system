import { PartialType } from '@nestjs/mapped-types';
import { CreateFinePaymentDto } from './create-fine-payment.dto';

export class UpdateFinePaymentDto extends PartialType(CreateFinePaymentDto) {}
