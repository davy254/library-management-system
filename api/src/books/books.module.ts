import { Module } from '@nestjs/common';
import { ReviewsModule } from '../reviews/reviews.module';
import { BooksService } from './books.service';
import { BooksController } from './books.controller';

@Module({
  imports: [ReviewsModule],
  controllers: [BooksController],
  providers: [BooksService],
})
export class BooksModule {}