import {
  BadRequestException, Controller, Logger, Module, Post, ServiceUnavailableException,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { Public } from '../common/decorators';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Memeriksa apakah sebuah foto adalah kompos, memakai layanan model (model_api, FastAPI).
 * Foto TIDAK disimpan; hanya diteruskan lalu dibuang.
 * Publik (aplikasi belum login saat memilih foto), jadi dibatasi ketat per IP.
 */
@Controller('photo-check')
export class PhotoCheckController {
  private readonly log = new Logger('PhotoCheck');

  @Public() @Post() @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) =>
      ALLOWED.has(file.mimetype) ? cb(null, true) : cb(new BadRequestException('Hanya foto JPG, PNG, atau WEBP'), false),
  }))
  async check(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih foto dulu');
    const base = (process.env.MODEL_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname || 'foto.jpg');

    let res: Response;
    try {
      res = await fetch(`${base}/predict`, { method: 'POST', body: form, signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      this.log.warn(`Layanan model tidak terjangkau di ${base}: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Pemeriksaan foto sedang tidak tersedia');
    }
    if (!res.ok) {
      this.log.warn(`Layanan model membalas ${res.status}`);
      throw new ServiceUnavailableException('Pemeriksaan foto sedang tidak tersedia');
    }
    const body = (await res.json()) as { kompos: boolean; score: number };
    return { kompos: body.kompos, score: body.score };
  }
}

@Module({ controllers: [PhotoCheckController] })
export class PhotoCheckModule {}
