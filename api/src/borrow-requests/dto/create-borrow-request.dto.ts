import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateBorrowRequestDto {
  @IsInt()
  @Min(1)
  bookId: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}