import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthedRequest, JwtPayload } from '../common/auth.types';
import { IS_OPTIONAL_AUTH, IS_PUBLIC, PERMISSIONS, ROLES } from '../common/decorators';
import { UserRole } from '../common/enums';
import { User } from '../entities';
import { RbacService } from '../rbac/rbac.service';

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
    private readonly rbac: RbacService,
    @InjectRepository(User) private readonly users: Repository<User>,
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
    if (payload.typ !== 'access') throw new UnauthorizedException('Jenis token salah');

    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user || user.tokenVersion !== payload.tv) {
      if (optional) return true;
      throw new UnauthorizedException('Sesi tidak berlaku, silakan masuk lagi');
    }
    req.user = user;
    req.sessionId = payload.sid;

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES, targets);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('Kamu tidak punya akses ke fitur ini');
    }

    const need = this.reflector.getAllAndOverride<string[]>(PERMISSIONS, targets);
    if (need?.length) {
      const have = await this.rbac.permissionsOf(user.role);
      if (!need.every((p) => have.includes(p))) throw new ForbiddenException('Kamu tidak punya izin untuk tindakan ini');
    }
    return true;
  }
}