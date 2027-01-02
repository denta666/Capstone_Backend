import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, RequirePermission, Roles } from '../common/decorators';
import { UserRole } from '../common/enums';
import { User } from '../entities';
import { PayoutsService } from './payouts.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class BankAccountDto {
  @Transform(trim) @IsString() @Length(2, 40) bankName!: string;
  @Transform(trim) @Matches(/^[0-9]{5,20}$/, { message: 'Nomor rekening hanya angka, 5 sampai 20 digit' }) accountNumber!: string;
  @Transform(trim) @IsString() @Length(2, 100) accountName!: string;
}

export class CreatePayoutDto {
  @IsUUID() sellerId!: string;
  @IsUUID() idempotencyKey!: string;
  @IsInt() @Min(1) @Max(1_000_000_000) amount!: number;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(100) reference?: string;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(300) note?: string;
}

/** Rekening, saldo, dan riwayat pencairan milik penjual yang sedang login. */
@Roles(UserRole.penjual)
@Controller('seller')
export class SellerPayoutsController {
  constructor(private readonly svc: PayoutsService) {}

  @Get('bank-account') async bank(@CurrentUser() u: User) { return (await this.svc.getBank(u.id)) ?? null; }
  @Put('bank-account') saveBank(@CurrentUser() u: User, @Body() dto: BankAccountDto) { return this.svc.saveBank(u.id, dto); }
  @Get('balance') balance(@CurrentUser() u: User) { return this.svc.summary(u.id); }
  @Get('payouts') payouts(@CurrentUser() u: User) { return this.svc.history(u.id); }
}

/** Halaman Pencairan di panel admin. */
@Controller('admin/payouts')
export class AdminPayoutsController {
  constructor(private readonly svc: PayoutsService) {}

  @RequirePermission('payout.view') @Get('due') due() { return this.svc.due(); }
  @RequirePermission('payout.view') @Get() history() { return this.svc.allHistory(); }
  @RequirePermission('payout.create') @Post() create(@CurrentUser() admin: User, @Body() dto: CreatePayoutDto) { return this.svc.createPayout(admin, dto); }
}