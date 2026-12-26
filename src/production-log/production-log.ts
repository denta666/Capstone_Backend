import { Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Repository } from 'typeorm';
import { CurrentUser, Roles } from '../common/decorators';
import { ProductionStatus, ProductionType, UserRole } from '../common/enums';
import { newId } from '../common/id';
import { num } from '../config/env';
import { ProductionRecord, User } from '../entities';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ProductionDto {
  @IsEnum(ProductionType) type!: ProductionType;
  /** YYYY-MM-DD */
  @IsDateString({ strict: true }, { message: 'startDate harus berformat YYYY-MM-DD' }) startDate!: string;
  @Transform(trim) @IsString() @Length(1, 200) material!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1_000_000) inputKg!: number;
  @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000_000) cost!: number;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string | null;
  @ValidateIf((o) => o.yieldKg !== null && o.yieldKg !== undefined)
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) yieldKg?: number | null;
  @IsEnum(ProductionStatus) status!: ProductionStatus;
}

/** Bentuk sama dengan ProductionRecord di Flutter, termasuk `efficiency` dan `costPerKg`. */
function toDto(r: ProductionRecord) {
  const y = r.yieldKg;
  return {
    id: r.id, type: r.type, startDate: r.startDate, material: r.material, inputKg: r.inputKg, cost: r.cost,
    notes: r.notes, hasPhoto: !!r.photoUrl, photoUrl: r.photoUrl, yieldKg: y, status: r.status,
    efficiency: y != null && r.inputKg > 0 ? (y / r.inputKg) * 100 : null,
    costPerKg: y != null && y > 0 ? Math.round(r.cost / y) : null,
  };
}

@Injectable()
export class ProductionLogService {
  constructor(@InjectRepository(ProductionRecord) private readonly repo: Repository<ProductionRecord>) {}

  async list(u: User) {
    return (await this.repo.find({ where: { userId: u.id }, order: { startDate: 'DESC', createdAt: 'DESC' } })).map(toDto);
  }

  async summary(u: User) {
    const rows = await this.repo.find({ where: { userId: u.id } });
    const count = (s: ProductionStatus) => rows.filter((r) => r.status === s).length;
    return {
      berjalan: count(ProductionStatus.berjalan), selesai: count(ProductionStatus.selesai), gagal: count(ProductionStatus.gagal),
      totalInputKg: rows.reduce((s, r) => s + r.inputKg, 0),
      totalYieldKg: rows.filter((r) => r.status === ProductionStatus.selesai).reduce((s, r) => s + (r.yieldKg ?? 0), 0),
    };
  }

  async create(u: User, dto: ProductionDto) {
    const maxLogs = Math.max(1, num(process.env.MAX_PRODUCTION_LOGS, 200));
    const count = await this.repo.count({ where: { userId: u.id } });
    if (count >= maxLogs) {
      throw new ConflictException(`Batas maksimal ${maxLogs} catatan produksi tercapai. Hapus catatan lama terlebih dahulu.`);
    }
    const r = await this.repo.save(this.repo.create({ id: newId('r'), userId: u.id, ...this.fields(dto) }));
    return toDto(r);
  }

  async update(u: User, id: string, dto: ProductionDto) {
    const r = await this.mine(u, id);
    Object.assign(r, this.fields(dto));
    return toDto(await this.repo.save(r));
  }

  async remove(u: User, id: string) { await this.repo.remove(await this.mine(u, id)); }

  private fields(d: ProductionDto) {
    return {
      type: d.type, startDate: d.startDate.slice(0, 10), material: d.material, inputKg: d.inputKg, cost: d.cost,
      notes: d.notes ?? '', photoUrl: d.photoUrl ?? null, yieldKg: d.yieldKg ?? null, status: d.status,
    };
  }

  private async mine(u: User, id: string) {
    const r = await this.repo.findOne({ where: { id, userId: u.id } });
    if (!r) throw new NotFoundException('Catatan tidak ditemukan');
    return r;
  }
}

@Roles(UserRole.penjual)
@Controller('production-logs')
export class ProductionLogController {
  constructor(private readonly svc: ProductionLogService) {}
  @Get() list(@CurrentUser() u: User) { return this.svc.list(u); }
  @Get('summary') summary(@CurrentUser() u: User) { return this.svc.summary(u); }
  @Post() create(@CurrentUser() u: User, @Body() dto: ProductionDto) { return this.svc.create(u, dto); }
  @Patch(':id') update(@CurrentUser() u: User, @Param('id') id: string, @Body() dto: ProductionDto) { return this.svc.update(u, id, dto); }
  @HttpCode(204) @Delete(':id') async remove(@CurrentUser() u: User, @Param('id') id: string) { await this.svc.remove(u, id); }
}

@Module({ imports: [TypeOrmModule.forFeature([ProductionRecord])], controllers: [ProductionLogController], providers: [ProductionLogService] })
export class ProductionLogModule {}
