import {
  BadRequestException, Body, Controller, Get, Logger, Module, Post, ServiceUnavailableException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators';
import { PhotoCheckService } from './photo-check.service';

/** Proxy untuk fitur EcoBot dan prediksi produksi; pemeriksaan foto dipakai saat seller menyimpan produk. */
@Controller('photo-check')
export class PhotoCheckController {
  private readonly log = new Logger('PhotoCheck');

  /** Agen RAG EcoHome. Permintaan diproksi ke model API dengan timeout dan fallback aman. */
  @Public() @Post('agent/chat') @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async agentChat(@Body() body: { message?: string; role?: string }) {
    const message = body?.message?.trim();
    if (!message) throw new BadRequestException('Pesan tidak boleh kosong');

    const base = (process.env.MODEL_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, role: body.role || 'pembeli' }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Model API membalas ${res.status}`);
      return await res.json();
    } catch (e) {
      this.log.warn(`Agen RAG tidak terjangkau: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Asisten EcoBot sedang tidak tersedia');
    }
  }

  @Public() @Get('agent/predict-production/schema') @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async predictProductionSchema() {
    const base = (process.env.MODEL_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/predict-production/schema`, {
        signal: AbortSignal.timeout(15_000),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new BadRequestException(typeof data?.detail === 'string' ? data.detail : 'Model prediksi produksi belum tersedia');
      }
      return data;
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      this.log.warn(`Model prediksi produksi tidak terjangkau: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Prediksi produksi sedang tidak tersedia');
    }
  }

  @Public() @Post('agent/predict-production') @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async predictProduction(@Body() body: { features?: Record<string, number> }) {
    if (!body?.features) throw new BadRequestException('Data fitur prediksi wajib diisi');

    const base = (process.env.MODEL_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/predict-production`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ features: body.features }),
        signal: AbortSignal.timeout(15_000),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new BadRequestException(typeof data?.detail === 'string' ? data.detail : 'Prediksi produksi gagal');
      }
      return data;
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      this.log.warn(`Model prediksi produksi tidak terjangkau: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Prediksi produksi sedang tidak tersedia');
    }
  }
}

@Module({
  controllers: [PhotoCheckController],
  providers: [PhotoCheckService],
  exports: [PhotoCheckService],
})
export class PhotoCheckModule {}
