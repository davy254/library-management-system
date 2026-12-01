import { IsInt, IsString, Matches } from 'class-validator';

export class StartFinePaymentDto {
  @IsInt()
  borrowRequestId: number;

  @IsString()
  @Matches(/^(?:\+?254|0)[17]\d{8}$/, {
    message: 'Enter a valid Safaricom number, for example 0712345678',
  })
  phone: string;
}