import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { IsEnum } from 'class-validator';
import { CurrentUser, Public } from '../common/decorators';
import { PaymentResult } from '../common/enums';
import { User } from '../entities';
import { PaymentsService } from './payments.service';

class SimulateDto { @IsEnum(PaymentResult) result!: PaymentResult }

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Membuat (atau mengambil ulang) sesi Snap untuk pesanan. Flutter: PaymentService.createSession(). */
  @HttpCode(200) @Post('orders/:id/payment')
  session(@CurrentUser() u: User, @Param('id') id: string) { return this.payments.createSession(u, id); }

  /** Tarik status dari Midtrans lalu kembalikan pesanan terbaru. */
  @HttpCode(200) @Post('orders/:id/payment/sync')
  sync(@CurrentUser() u: User, @Param('id') id: string) { return this.payments.sync(u, id); }

  /** Hanya aktif saat PAYMENT_PROVIDER=mock. */
  @HttpCode(200) @Post('orders/:id/payment/simulate')
  simulate(@CurrentUser() u: User, @Param('id') id: string, @Body() dto: SimulateDto) { return this.payments.simulate(u, id, dto.result); }

  /** Daftarkan URL ini sebagai "Payment Notification URL" di dashboard Midtrans. */
  @Public() @SkipThrottle() @HttpCode(200) @Post('payments/midtrans/notification')
  webhook(@Body() body: Record<string, string>) { return this.payments.handleMidtransNotification(body); }
}
