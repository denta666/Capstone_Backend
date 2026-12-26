import {
  BadRequestException, Controller, Module, Post, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { memoryStorage } from 'multer';
import { join } from 'path';

const MAX_BYTES = 5 * 1024 * 1024;

/** Jenis gambar ditentukan dari ISI file (magic bytes), bukan dari Content-Type atau nama file yang bisa dipalsukan. */
function detectImage(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/** POST /uploads/images (multipart, field "file"). Butuh login. Mengembalikan { url: "/uploads/<nama>.<ext>" }. */
@Controller('uploads')
export class UploadsController {
  @Post('images')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } }))
  async image(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih foto dulu');
    const ext = detectImage(file.buffer);
    if (!ext) throw new BadRequestException('Berkas bukan foto JPG, PNG, atau WEBP yang valid');

    const dir = join(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads');
    await mkdir(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`; // nama dibuat server: tidak ada path traversal dari nama asli
    await writeFile(join(dir, name), file.buffer);
    return { url: `/uploads/${name}` };
  }
}

@Module({ controllers: [UploadsController] })
export class UploadsModule {}
