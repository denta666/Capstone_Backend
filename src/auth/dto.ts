import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
export const PHONE_RE = /^[0-9+]{9,15}$/;

export class RegisterDto {
  @Transform(trim) @IsString() @Length(2, 100) name!: string;
  @Transform(lower) @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(8, { message: 'Kata sandi minimal 8 karakter' }) @MaxLength(72) password!: string;
  @IsOptional() @Transform(trim) @Matches(PHONE_RE, { message: 'Nomor HP tidak valid' }) phone?: string;
}

export class LoginDto {
  @Transform(lower) @IsEmail() email!: string;
  @IsString() @MaxLength(72) password!: string;
}

export class RefreshDto { @IsString() refreshToken!: string }

export class UpdateProfileDto {
  @Transform(trim) @IsString() @Length(2, 100) name!: string;
  @Transform(trim) @IsOptional() @Matches(PHONE_RE, { message: 'Nomor HP tidak valid' }) phone?: string;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(300) address?: string;
}

export class ChangePasswordDto {
  @IsString() @MaxLength(72) currentPassword!: string;
  @IsString() @MinLength(8) @MaxLength(72) newPassword!: string;
}

export class ForgotPasswordDto { @Transform(lower) @IsEmail() email!: string }

export class ResetPasswordDto {
  @IsString() token!: string;
  @IsString() @MinLength(8, { message: 'Kata sandi minimal 8 karakter' }) @MaxLength(72) newPassword!: string;
}
