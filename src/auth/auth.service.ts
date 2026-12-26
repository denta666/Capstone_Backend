import { BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { MoreThan, Repository } from 'typeorm';
import { JwtPayload } from '../common/auth.types';
import { UserRole } from '../common/enums';
import { User } from '../entities';
import { MailService } from '../mail/mail.service';
import { toUserDto } from '../users/user.mapper';
import { RegisterDto, UpdateProfileDto } from './dto';

// Hash tiruan untuk menyamakan waktu respon saat email tidak ditemukan.
const DUMMY_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO5dQkKQ5mQ8v0b1l3Wc1m0e3Yw0o8k5K';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  private async issueTokens(user: User) {
    const base = { sub: user.id, tv: user.tokenVersion };
    const accessToken = await this.jwt.signAsync({ ...base, typ: 'access' } satisfies JwtPayload);
    const refreshToken = await this.jwt.signAsync({ ...base, typ: 'refresh' } satisfies JwtPayload, {
      secret: this.config.getOrThrow('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN') ?? '30d',
    });
    return { accessToken, refreshToken, user: toUserDto(user) };
  }

  /** Semua akun baru adalah pembeli (sama seperti AuthController.register di Flutter). */
  async register(dto: RegisterDto) {
    if (await this.users.exists({ where: { email: dto.email } })) throw new ConflictException('Email sudah terdaftar');
    const user = await this.users.save(
      this.users.create({
        name: dto.name,
        email: dto.email,
        phone: dto.phone ?? '',
        passwordHash: await bcrypt.hash(dto.password, 12),
        role: UserRole.pembeli,
      }),
    );
    return this.issueTokens(user);
  }

  async login(email: string, password: string) {
    const user = await this.users.findOne({ where: { email } });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('Email atau kata sandi salah');
    return this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, { secret: this.config.getOrThrow('JWT_REFRESH_SECRET') });
    } catch {
      throw new UnauthorizedException('Refresh token tidak valid');
    }
    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (payload.typ !== 'refresh' || !user || user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException('Refresh token tidak valid');
    }
    return this.issueTokens(user);
  }

  async updateProfile(user: User, dto: UpdateProfileDto) {
    user.name = dto.name;
    user.phone = dto.phone ?? user.phone;
    user.address = dto.address ?? user.address;
    return toUserDto(await this.users.save(user));
  }

  async changePassword(user: User, current: string, next: string) {
    if (!(await bcrypt.compare(current, user.passwordHash))) throw new BadRequestException('Kata sandi saat ini salah');
    user.passwordHash = await bcrypt.hash(next, 12);
    user.tokenVersion += 1; // semua token lama jadi tidak berlaku
    return this.issueTokens(await this.users.save(user));
  }

  /**
   * Selalu mengembalikan respons yang sama (tidak membocorkan email terdaftar).
   * Mengirim email tautan reset via SMTP (lihat src/mail/mail.service.ts).
   * Saat SMTP_HOST belum diisi di mode dev, tautan dicetak ke log server.
   */
  async forgotPassword(email: string) {
    const user = await this.users.findOne({ where: { email } });
    if (user) {
      const token = randomBytes(32).toString('hex');
      user.resetTokenHash = sha256(token);
      user.resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000);
      await this.users.save(user);
      try {
        await this.mail.sendPasswordReset(user.email, user.name, token);
      } catch (err) {
        this.log.error(`Gagal mengirim email reset kata sandi ke ${email}: ${(err as Error).message}`);
      }
    }
    return { message: 'Jika email terdaftar, tautan untuk mengatur ulang kata sandi akan dikirim.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.users.findOne({ where: { resetTokenHash: sha256(token), resetTokenExpires: MoreThan(new Date()) } });
    if (!user) throw new BadRequestException('Token tidak valid atau sudah kedaluwarsa');
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion += 1;
    user.resetTokenHash = null;
    user.resetTokenExpires = null;
    await this.users.save(user);
    return { message: 'Kata sandi diperbarui. Silakan masuk.' };
  }
}
