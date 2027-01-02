import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { UserRole } from './enums';
import { AuthedRequest } from './auth.types';

export const IS_PUBLIC = 'isPublic';
export const IS_OPTIONAL_AUTH = 'isOptionalAuth';
export const ROLES = 'roles';
export const PERMISSIONS = 'permissions';

/** Endpoint terbuka tanpa token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Token opsional: kalau ada dan valid, `req.user` terisi. */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH, true);
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);
/** Endpoint butuh SEMUA izin yang disebut (nama dari tabel `permissions`, mis. 'payout.create'). */
export const RequirePermission = (...perms: string[]) => SetMetadata(PERMISSIONS, perms);

export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});

export const CurrentSessionId = createParamDecorator((_d: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().sessionId || '';
});