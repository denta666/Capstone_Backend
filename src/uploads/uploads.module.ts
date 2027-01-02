import {
  BadRequestException, Controller, Module, Post, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { memoryStorage } from 'multer';
import { join } from 'path';
import { detectImage } from '../photo-check/image-file';
import type { DetectedImage } from '../photo-check/photo-check.service';

const MAX_BYTES = 5 * 1024 * 1024;

/** Upload foto umum dan foto produk; klasifikasi dilakukan saat produk dikirim untuk disimpan. */
@Controller('uploads')
export class UploadsController {
  @Post('images')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } }))
  async image(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih foto dulu');
    const detected = detectImage(file.buffer);
    if (!detected) throw new BadRequestException('Berkas bukan foto JPG, PNG, atau WEBP yang valid');
    return this.save(file, detected);
  }

  @Post('product-images')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } }))
  async productImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih foto dulu');
    const detected = detectImage(file.buffer);
    if (!detected) throw new BadRequestException('Berkas bukan foto JPG, PNG, atau WEBP yang valid');
    return this.save(file, detected, true);
  }

  private async save(
    file: Express.Multer.File,
    detected: DetectedImage,
    productImage = false,
  ) {
    const dir = join(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads');
    await mkdir(dir, { recursive: true });
    const prefix = productImage ? 'product-' : '';
    const name = `${prefix}${randomUUID()}.${detected.ext}`;
    await writeFile(join(dir, name), file.buffer);
    return { url: `/uploads/${name}` };
  }
}

@Module({ controllers: [UploadsController] })
export class UploadsModule {}
