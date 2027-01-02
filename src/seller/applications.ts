import { Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { InjectDataSource, InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import { PHONE_RE } from '../auth/dto';
import { CurrentUser, Roles } from '../common/decorators';
import { ApplicationStatus, UserRole } from '../common/enums';
import { SellerApplication, User } from '../entities';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { isUniqueViolation } from '../common/database-errors';
import { RequirePermission } from '../common/decorators';

// Sama dengan _productTypes dan _sources di seller_application_screen.dart
const TYPES = ['Kompos'];
const SOURCES = ['Produksi sendiri', 'Kelompok / bank sampah', 'Reseller'];
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ApplicationDto {
  @Transform(trim) @IsString() @Length(2, 100) storeName!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @IsIn(TYPES, { each: true }) productTypes!: string[];
  @IsIn(SOURCES) source!: string;
  @Transform(trim) @IsString() @Length(2, 100) city!: string;
  @Transform(trim) @IsString() @Length(5, 300) address!: string;
  @Transform(trim) @Matches(PHONE_RE, { message: 'Nomor HP tidak valid' }) phone!: string;
  @Transform(trim) @IsString() @Length(10, 1000) description!: string;
}

export class DecisionDto {
  @IsBoolean() approve!: boolean;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class ListQuery { @IsOptional() @IsEnum(ApplicationStatus) status?: ApplicationStatus }

/** Bentuk sama dengan SellerApplication di Flutter. */
const toDto = (a: SellerApplication) => ({
  id: a.id, email: a.user?.email, storeName: a.storeName, productTypes: a.productTypes, source: a.source, city: a.city,
  address: a.address, phone: a.phone, description: a.description, submittedAt: a.submittedAt, status: a.status,
  rejectionNote: a.rejectionNote, decidedAt: a.decidedAt,
});

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(SellerApplication) private readonly repo: Repository<SellerApplication>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly notifications: NotificationsService,
  ) {}

  mine(user: User) { return this.repo.findOne({ where: { userId: user.id } }).then((a) => (a ? toDto(a) : null)); }

  async submit(user: User, dto: ApplicationDto) {
    if (user.role !== UserRole.pembeli) throw new ConflictException('Akunmu sudah terdaftar sebagai penjual');
    const existing = await this.repo.findOne({ where: { userId: user.id } });
    if (existing?.status === ApplicationStatus.menunggu) throw new ConflictException('Pengajuanmu masih menunggu verifikasi');

    let saved: SellerApplication;
    try {
      saved = await this.repo.save(this.repo.create({
        ...(existing ?? {}), userId: user.id, ...dto,
        status: ApplicationStatus.menunggu, rejectionNote: null, decidedAt: null, submittedAt: new Date(),
      }));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Pengajuanmu masih menunggu verifikasi');
      }
      throw error;
    }
    if (!user.phone) await this.ds.getRepository(User).update({ id: user.id }, { phone: dto.phone });
    return toDto(await this.repo.findOneOrFail({ where: { id: saved.id } }));
  }

  async list(status?: ApplicationStatus) {
    const rows = await this.repo.find({ where: status ? { status } : {}, order: { submittedAt: 'DESC' } });
    return rows.map(toDto);
  }

  /** Pengganti demoDecideApplication di Flutter: keputusan dibuat admin di server. */
  async decide(id: string, dto: DecisionDto) {
    return this.ds.transaction(async (m) => {
      const a = await m.findOne(SellerApplication, { where: { id }, lock: { mode: 'pessimistic_write', tables: ['seller_applications'] } });
      if (!a) throw new NotFoundException('Pengajuan tidak ditemukan');
      if (a.status !== ApplicationStatus.menunggu) throw new ConflictException('Pengajuan ini sudah diputuskan');
      a.decidedAt = new Date();
      if (dto.approve) {
        a.status = ApplicationStatus.disetujui;
        await m.update(User, { id: a.userId, role: UserRole.pembeli }, { role: UserRole.penjual });
      } else {
        a.status = ApplicationStatus.ditolak;
        a.rejectionNote = dto.note || 'Informasi usaha belum memenuhi syarat. Lengkapi lalu ajukan kembali.';
      }
      await m.save(SellerApplication, a);
      const saved = toDto(await m.findOneOrFail(SellerApplication, { where: { id } }));
      await this.notifications.create({
        userId: a.userId,
        type: 'seller-application',
        title: dto.approve ? 'Pengajuan penjual disetujui' : 'Pengajuan penjual ditolak',
        body: dto.approve
          ? 'Akunmu sekarang berstatus penjual.'
          : (dto.note || 'Pengajuanmu ditolak. Lengkapi data lalu ajukan kembali.'),
        link: '/account',
      });
      return saved;
    });
  }
}

@Controller('seller-applications')
export class ApplicationsController {
  constructor(private readonly svc: ApplicationsService) {}
  @Get('me') mine(@CurrentUser() u: User) { return this.svc.mine(u); }
  @Post() submit(@CurrentUser() u: User, @Body() dto: ApplicationDto) { return this.svc.submit(u, dto); }
}

@Controller('admin/seller-applications')
export class AdminApplicationsController {
  constructor(private readonly svc: ApplicationsService) {}
  @RequirePermission('seller_application.view')
  @Get() list(@Query() q: ListQuery) { return this.svc.list(q.status); }
  @RequirePermission('seller_application.review')
  @Patch(':id/decision') decide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) { return this.svc.decide(id, dto); }
}

@Module({
  imports: [TypeOrmModule.forFeature([SellerApplication, User]), NotificationsModule],
  controllers: [ApplicationsController, AdminApplicationsController],
  providers: [ApplicationsService],
})
export class ApplicationsModule {}
