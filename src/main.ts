import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const log = new Logger('Bootstrap');

  // Migrasi otomatis saat start (idempoten). Matikan dengan RUN_MIGRATIONS=false kalau dijalankan terpisah.
  if (process.env.RUN_MIGRATIONS !== 'false') {
    const ran = await app.get(DataSource).runMigrations();
    if (ran.length) log.log(`Migrasi dijalankan: ${ran.map((m) => m.name).join(', ')}`);
  }

  // CSP bawaan helmet (tanpa script inline) tetap aktif. `upgrade-insecure-requests` dimatikan supaya
  // halaman /admin bisa dibuka lewat http://localhost saat pengembangan; di production, TLS dipasang di reverse proxy.
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // gambar /uploads dipakai app mobile/web
    contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } },
  }));
  app.setGlobalPrefix('api/v1', { exclude: [] });
  app.enableCors({
    origin: process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim()) : false,
    credentials: false,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
  app.useStaticAssets(join(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads'), { prefix: '/uploads', index: false, maxAge: '7d' });
  // Halaman admin (statis): http://<host>/admin
  app.useStaticAssets(join(process.cwd(), 'public', 'admin'), {
    prefix: '/admin',
    index: 'index.html',
    setHeaders: (res) => { res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('Cache-Control', 'no-cache'); },
  });
  // Landing page publik di "/" (public/index.html + landing.css/js). /admin dan /uploads didaftarkan lebih dulu.
  app.useStaticAssets(join(process.cwd(), 'public'), { index: 'index.html', maxAge: '5m' });
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  log.log(`API berjalan di http://localhost:${port}/api/v1 (pembayaran: ${process.env.PAYMENT_PROVIDER ?? 'mock'})`);
}
void bootstrap();
