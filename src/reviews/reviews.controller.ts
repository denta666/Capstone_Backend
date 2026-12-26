import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser, Public } from '../common/decorators';
import { User } from '../entities';
import { CreateReviewDto, ReviewsService } from './reviews.service';

@Controller('products/:productId/reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}
  @Public() @Get() list(@Param('productId') id: string) { return this.reviews.list(id); }
  @Post() create(@CurrentUser() u: User, @Param('productId') id: string, @Body() dto: CreateReviewDto) { return this.reviews.create(u, id, dto); }
}
