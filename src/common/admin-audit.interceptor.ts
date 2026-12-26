import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Observable, tap } from 'rxjs';
import { DataSource } from 'typeorm';
import { AdminAuditLog } from '../entities/admin-audit-log.entity';
import { AuthedRequest } from './auth.types';
import { UserRole } from './enums';

const SENSITIVE_KEY = /pass(word)?|token|secret|authorization|cookie/i;

function sanitizeBody(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeBody(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[DISENSOR]' : sanitizeBody(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) return `${value.slice(0, 500)}…`;
  return value;
}

/**
 * Jejak audit: setiap tindakan ubah data (bukan GET) oleh akun admin yang BERHASIL
 * dicatat ke log server DAN tabel `admin_audit_logs` agar tidak hilang saat container dibuat ulang.
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly log = new Logger('AUDIT');

  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest & {
      method: string;
      originalUrl?: string;
      url: string;
      body?: unknown;
      ip?: string;
    }>();
    const res = ctx.switchToHttp().getResponse<{ statusCode?: number }>();
    const user = req.user;
    if (!user || user.role !== UserRole.admin || req.method === 'GET') return next.handle();

    return next.handle().pipe(
      tap(() => {
        const path = (req.originalUrl ?? req.url).slice(0, 500);
        const safeBody = req.body && typeof req.body === 'object'
          ? (sanitizeBody(req.body) as Record<string, unknown>)
          : null;
        const bodyText = safeBody ? JSON.stringify(safeBody).slice(0, 300) : '';
        const statusCode = res?.statusCode ?? 200;
        const ip = typeof req.ip === 'string' ? req.ip.slice(0, 100) : null;

        this.log.log(`${user.email} ${req.method} ${path} ${statusCode} ${bodyText}`);

        void this.ds.getRepository(AdminAuditLog)
          .save({
            adminId: user.id,
            adminEmail: user.email,
            method: req.method,
            path,
            statusCode,
            body: safeBody,
            ip,
          })
          .catch((err) => this.log.error(`Gagal menyimpan audit log ke DB: ${(err as Error).message}`));
      }),
    );
  }
}
