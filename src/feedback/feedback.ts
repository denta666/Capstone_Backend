import { Body, Controller, Get, Injectable, Module, Post } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { Repository } from 'typeorm';
import { CurrentUser, OptionalAuth } from '../common/decorators';
import { FeedbackCategory } from '../common/enums';
import { newId } from '../common/id';
import { Feedback, User } from '../entities';

export class FeedbackDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(5) rating!: number;
  @IsEnum(FeedbackCategory) category!: FeedbackCategory;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @Length(3, 2000) message!: string;
  @IsOptional() @IsString() @MaxLength(500) screenshotUrl?: string;
}

const toDto = (f: Feedback) => ({
  id: f.id, email: f.email, rating: f.rating, category: f.category, message: f.message, screenshotUrl: f.screenshotUrl, createdAt: f.createdAt,
});

@Injectable()
export class FeedbackService {
  constructor(@InjectRepository(Feedback) private readonly repo: Repository<Feedback>) {}

  async submit(user: User | undefined, dto: FeedbackDto) {
    const f = await this.repo.save(this.repo.create({
      id: newId('fb'), userId: user?.id ?? null, email: user?.email ?? '',
      rating: dto.rating, category: dto.category, message: dto.message, screenshotUrl: dto.screenshotUrl ?? null,
    }));
    return toDto(f);
  }

  async mine(user: User) {
    return (await this.repo.find({ where: { userId: user.id }, order: { createdAt: 'DESC' } })).map(toDto);
  }
}

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly svc: FeedbackService) {}
  /** Boleh tanpa login (tamu); kalau ada token valid, feedback dikaitkan ke akun. */
  @OptionalAuth() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post()
  submit(@CurrentUser() u: User | undefined, @Body() dto: FeedbackDto) { return this.svc.submit(u, dto); }
  @Get('mine') mine(@CurrentUser() u: User) { return this.svc.mine(u); }
}

@Module({ imports: [TypeOrmModule.forFeature([Feedback])], controllers: [FeedbackController], providers: [FeedbackService] })
export class FeedbackModule {}
