import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { PRODUCT_CATEGORIES } from '../common/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ProductFieldsDto {
  @Transform(trim) @IsString() @Length(2, 120) name!: string;
  @IsIn(PRODUCT_CATEGORIES) category!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000) price!: number;
  @Transform(trim) @IsString() @Length(1, 60) unit!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) stock!: number;
  @Transform(trim) @IsString() @Length(2, 100) location!: string;
  @Transform(trim) @IsString() @Length(1, 2000) description!: string;
  /** Hasil dari POST /uploads/images, atau URL http(s). Kirim null untuk menghapus foto. */
  @IsOptional() @IsString() @MaxLength(500) imageUrl?: string | null;
}

export class CreateProductDto extends ProductFieldsDto {}

export class UpdateProductDto extends ProductFieldsDto {
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class StockDto { @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) stock!: number }
export class ActiveDto { @IsBoolean() isActive!: boolean }

export class ListProductsQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(PRODUCT_CATEGORIES) category?: string;
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc', 'rating']) sort?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}
