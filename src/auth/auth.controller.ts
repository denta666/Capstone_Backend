import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentSessionId, CurrentUser, Public } from '../common/decorators';
import { User } from '../entities';
import { toUserDto } from '../users/user.mapper';
import { AuthService } from './auth.service';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, RefreshDto, RegisterDto, ResetPasswordDto, UpdateProfileDto } from './dto';

const strict = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Throttle(strict) @Post('register')
  register(@Body() dto: RegisterDto) { return this.auth.register(dto); }

  @Public() @Throttle(strict) @HttpCode(200) @Post('login')
  login(@Body() dto: LoginDto) { return this.auth.login(dto.email, dto.password); }

  @Public() @Throttle(strict) @HttpCode(200) @Post('refresh')
  refresh(@Body() dto: RefreshDto) { return this.auth.refresh(dto.refreshToken); }

  @HttpCode(204) @Post('logout')
  logout(@CurrentUser() user: User, @CurrentSessionId() sessionId: string) {
    return this.auth.logout(user, sessionId);
  }

  @Get('me')
  me(@CurrentUser() user: User) { return toUserDto(user); }

  @Patch('me')
  update(@CurrentUser() user: User, @Body() dto: UpdateProfileDto) { return this.auth.updateProfile(user, dto); }

  @Throttle(strict) @HttpCode(200) @Post('change-password')
  change(@CurrentUser() user: User, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
  }

  @Public() @Throttle(strict) @HttpCode(200) @Post('forgot-password')
  forgot(@Body() dto: ForgotPasswordDto) { return this.auth.forgotPassword(dto.email); }

  @Public() @Throttle(strict) @HttpCode(200) @Post('reset-password')
  reset(@Body() dto: ResetPasswordDto) { return this.auth.resetPassword(dto.token, dto.newPassword); }
}
