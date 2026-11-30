import { IsInt, IsOptional, IsString, Min, MaxLength } from 'class-validator';

export class CreateBorrowRequestDto {
  @IsInt()
  @Min(1)
  bookId: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
