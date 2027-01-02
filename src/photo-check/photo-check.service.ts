import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { detectImage } from './image-file';

export interface DetectedImage {
  ext: string;
  mime: string;
}

export type CompostPhotoDecision = 'kompos' | 'bukan_kompos' | 'review';

export interface PhotoCheckResult {
  decision: CompostPhotoDecision;
  kompos: boolean;
  score: number;
}

@Injectable()
export class PhotoCheckService {
  private readonly log = new Logger(PhotoCheckService.name);

  async check(buffer: Buffer): Promise<PhotoCheckResult> {
    const image = detectImage(buffer);
    if (!image) throw new BadRequestException('Berkas bukan foto JPG, PNG, atau WEBP yang valid');

    const base = (process.env.MODEL_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(buffer)], { type: image.mime }),
      `foto.${image.ext}`,
    );

    let response: Response;
    try {
      response = await fetch(`${base}/predict`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      this.log.warn(`Layanan model tidak terjangkau di ${base}: ${(error as Error).message}`);
      throw new ServiceUnavailableException('Pemeriksaan foto sedang tidak tersedia');
    }
    if (!response.ok) {
      this.log.warn(`Layanan model membalas ${response.status}`);
      throw new ServiceUnavailableException('Pemeriksaan foto sedang tidak tersedia');
    }

    let result: unknown;
    try {
      result = await response.json();
    } catch {
      throw new ServiceUnavailableException('Respons model foto tidak valid');
    }
    if (
      typeof result !== 'object' ||
      result === null ||
      !('decision' in result) ||
      !('kompos' in result) ||
      typeof result.kompos !== 'boolean' ||
      !('score' in result) ||
      typeof result.score !== 'number' ||
      !Number.isFinite(result.score) ||
      result.score < 0 ||
      result.score > 1
    ) {
      throw new ServiceUnavailableException('Respons model foto tidak valid');
    }
    if (result.decision !== 'kompos' && result.decision !== 'bukan_kompos' && result.decision !== 'review') {
      throw new ServiceUnavailableException('Respons model foto tidak valid');
    }
    const decision = result.decision;
    if (result.kompos !== (decision === 'kompos')) {
      throw new ServiceUnavailableException('Respons model foto tidak valid');
    }
    return { decision, kompos: result.kompos, score: result.score };
  }
}
