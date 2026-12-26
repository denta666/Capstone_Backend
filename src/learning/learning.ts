import { Body, Controller, Get, Injectable, Module, Put } from '@nestjs/common';
import { InjectDataSource, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { CurrentUser } from '../common/decorators';
import { LearningProgress, User } from '../entities';

/**
 * Konten panduan (GuideData) tetap di aplikasi karena memuat IconData Flutter.
 * Server hanya menyimpan centang per pengguna: kunci (guideId, step, item).
 */
export class SetProgressDto {
  @IsString() @MaxLength(60) guideId!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(100) step!: number;
  /** Indeks item checklist yang diubah. Kirim semua indeks untuk "selesaikan tahap". */
  @IsArray() @ArrayMaxSize(100) @IsInt({ each: true }) @Min(0, { each: true }) @Max(1000, { each: true }) items!: number[];
  @IsBoolean() checked!: boolean;
}

@Injectable()
export class LearningService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async get(user: User) {
    const rows = await this.ds.getRepository(LearningProgress).find({ where: { userId: user.id } });
    const u = await this.ds.getRepository(User).findOneByOrFail({ id: user.id });
    return {
      lastGuideId: u.lastGuideId,
      checked: rows.map((r) => ({ guideId: r.guideId, step: r.step, item: r.item, key: `${r.guideId}:${r.step}:${r.item}` })),
    };
  }

  async set(user: User, dto: SetProgressDto) {
    const items = [...new Set(dto.items)];
    await this.ds.transaction(async (m) => {
      if (dto.checked && items.length) {
        await m.createQueryBuilder().insert().into(LearningProgress)
          .values(items.map((item) => ({ userId: user.id, guideId: dto.guideId, step: dto.step, item })))
          .orIgnore().execute();
      } else if (items.length) {
        await m.createQueryBuilder().delete().from(LearningProgress)
          .where('user_id = :u AND guide_id = :g AND step = :s AND item IN (:...items)', { u: user.id, g: dto.guideId, s: dto.step, items }).execute();
      }
      await m.update(User, { id: user.id }, { lastGuideId: dto.guideId });
    });
    return this.get(user);
  }
}

@Controller('learning-progress')
export class LearningController {
  constructor(private readonly svc: LearningService) {}
  @Get() get(@CurrentUser() u: User) { return this.svc.get(u); }
  @Put() set(@CurrentUser() u: User, @Body() dto: SetProgressDto) { return this.svc.set(u, dto); }
}

@Module({ imports: [TypeOrmModule.forFeature([LearningProgress, User])], controllers: [LearningController], providers: [LearningService] })
export class LearningModule {}
