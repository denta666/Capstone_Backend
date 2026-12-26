import {
  BadRequestException, Controller, Logger, Module, Post, ServiceUnavailableException,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { Public } from '../common/decorators';

/** Jenis gambar ditentukan dari isi file (magic bytes), bukan Content-Type yang bisa dipalsukan. */
function detectImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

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
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  }))
  async check(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih foto dulu');
    const detected = detectImage(file.buffer);
    if (!detected) throw new BadRequestException('Hanya foto JPG, PNG, atau WEBP yang valid');
    const base = (process.env.MODEL_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file.buffer)], { type: detected.mime }), `foto.${detected.ext}`);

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
