import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from './common/decorators';

/** Konfigurasi publik untuk landing page. Tidak memuat rahasia apa pun. */
@Controller('public')
export class PublicController {
  constructor(private readonly config: ConfigService) {}

  @Public() @SkipThrottle() @Get('config')
  publicConfig() {
    return { playStoreUrl: this.config.get<string>('PLAYSTORE_URL') || null };
  }
}
