import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { OrderStatus, UserRole } from '../common/enums';

export class PageQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}
export class UsersQuery extends PageQuery { @IsOptional() @IsEnum(UserRole) role?: UserRole }
export class ProductsQuery extends PageQuery { @IsOptional() @IsIn(['listed', 'inactive', 'empty', 'pending']) status?: string }
export class OrdersQuery extends PageQuery { @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus }
export class ActiveDto { @IsBoolean() isActive!: boolean }
export class ProductReviewDto { @IsIn(['approve', 'reject']) decision!: 'approve' | 'reject' }
