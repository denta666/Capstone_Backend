import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuthedRequest } from './auth.types';
import { UserRole } from './enums';

/**
 * Jejak audit: setiap tindakan ubah data (bukan GET) oleh akun admin yang BERHASIL
 * dicatat ke log server, mis. siapa menyetujui pengajuan penjual atau menghapus produk.
 * Lihat dengan: docker compose logs api | findstr AUDIT
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly log = new Logger('AUDIT');

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest & { method: string; originalUrl?: string; url: string; body?: unknown }>();
    const user = req.user;
    if (!user || user.role !== UserRole.admin || req.method === 'GET') return next.handle();
    return next.handle().pipe(
      tap(() => {
        const body = req.body && typeof req.body === 'object' ? JSON.stringify(req.body).slice(0, 300) : '';
        this.log.log(`${user.email} ${req.method} ${req.originalUrl ?? req.url} ${body}`);
      }),
    );
  }
}