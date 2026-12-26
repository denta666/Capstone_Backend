import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PHONE_RE } from '../auth/dto';
import { COURIERS, PaymentMethod, SellerOrderStatus } from '../common/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class OrderItemDto {
  @IsString() @MaxLength(80) productId!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(1000) qty!: number;
}

/** Harga dan ongkir TIDAK diterima dari klien; server menghitung sendiri dari database. */
export class CreateOrderDto {
  @ValidateNested({ each: true }) @Type(() => OrderItemDto) @ArrayMinSize(1) @ArrayMaxSize(50) items!: OrderItemDto[];
  @IsIn(Object.keys(COURIERS)) courier!: string;
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @Transform(trim) @IsString() @Length(2, 100) recipient!: string;
  @Transform(trim) @Matches(PHONE_RE, { message: 'Nomor HP tidak valid' }) phone!: string;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(300) address?: string;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(100) city?: string;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class SellerStatusDto { @IsEnum(SellerOrderStatus) status!: SellerOrderStatus }

export class ReportQuery {
  /** 7, 30, atau 0 = semua. */
  @IsOptional() @Type(() => Number) @IsInt() @IsIn([0, 7, 30]) days?: number;
}
