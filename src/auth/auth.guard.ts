import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { AuthedRequest, JwtPayload } from '../common/auth.types';
import { IS_OPTIONAL_AUTH, IS_PUBLIC, ROLES } from '../common/decorators';
import { UserRole } from '../common/enums';
import { AuthSession, User } from '../entities';

/**
 * Guard global: semua endpoint butuh token kecuali ditandai @Public().
 * User dibaca dari DB tiap request, jadi perubahan peran (mis. disetujui jadi
 * penjual) dan penggantian kata sandi langsung berlaku.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AuthSession) private readonly sessions: Repository<AuthSession>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const optional = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH, targets);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;

    if (!token) {
      if (optional) return true;
      throw new UnauthorizedException('Token tidak ada');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      if (optional) return true;
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa');
    }
    if (payload.typ !== 'access' || !payload.sid) throw new UnauthorizedException('Jenis token salah');

    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user || user.tokenVersion !== payload.tv) {
      if (optional) return true;
      throw new UnauthorizedException('Sesi tidak berlaku, silakan masuk lagi');
    }
    const session = await this.sessions.findOne({
      where: {
        id: payload.sid,
        userId: user.id,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      select: { id: true },
    });
    if (!session) {
      if (optional) return true;
      throw new UnauthorizedException('Sesi tidak berlaku, silakan masuk lagi');
    }
    req.user = user;
    req.sessionId = session.id;

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES, targets);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('Kamu tidak punya akses ke fitur ini');
    }
    return true;
  }
}
