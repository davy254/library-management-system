import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const TARGET_STATUSES = ['APPROVED', 'REJECTED', 'RETURNED'] as const;

export class UpdateBorrowRequestDto {
  @IsIn(TARGET_STATUSES)
  status: (typeof TARGET_STATUSES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  decisionNote?: string;
}