import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Payment } from '../entities';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class RefundService {
  private readonly log = new Logger(RefundService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  async refundPaidOrder(orderId: string, amount: number, reason: string): Promise<{ mode: 'automatic' | 'manual'; status: string }> {
    const payRepo = this.ds.getRepository(Payment);
    const pay = await payRepo.findOne({ where: { orderId } });
    if (!pay || pay.status !== 'settlement') {
      return { mode: 'manual', status: 'not-paid' };
    }
    if (pay.refundStatus === 'refunded' || pay.refundStatus === 'succeeded') {
      return { mode: 'automatic', status: pay.refundStatus };
    }

    if (this.config.get('PAYMENT_PROVIDER') !== 'midtrans') {
      await payRepo.update({ orderId }, {
        refundStatus: 'refunded',
        refundAmount: amount,
        refundRaw: { simulated: true, reason },
        refundedAt: new Date(),
      });
      await this.notifyBuyer(orderId, 'Refund simulasi berhasil dicatat');
      return { mode: 'automatic', status: 'refunded' };
    }

    const key = this.config.get<string>('MIDTRANS_SERVER_KEY')?.trim();
    if (!key) {
      await payRepo.update({ orderId }, {
        refundStatus: 'manual',
        refundAmount: amount,
        refundRaw: { reason, mode: 'manual' },
      });
      await this.notifyBuyer(orderId, 'Pesanan dibatalkan. Refund memerlukan tindak lanjut manual.');
      return { mode: 'manual', status: 'manual' };
    }

    const prod = this.config.get('MIDTRANS_IS_PRODUCTION') === 'true';
    const base = prod ? 'https://api.midtrans.com/v2' : 'https://api.sandbox.midtrans.com/v2';
    const refundKey = `refund-${orderId}-${Date.now()}`;
    try {
      const res = await fetch(`${base}/${encodeURIComponent(orderId)}/refund`, {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        },
        body: JSON.stringify({ refund_key: refundKey, amount, reason }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(JSON.stringify(raw));
      await payRepo.update({ orderId }, {
        refundStatus: 'succeeded',
        refundAmount: amount,
        refundRaw: raw,
        refundedAt: new Date(),
      });
      await this.notifyBuyer(orderId, 'Pembayaran pesanan berhasil direfund.');
      return { mode: 'automatic', status: 'succeeded' };
    } catch (err) {
      this.log.error(`Refund Midtrans gagal untuk ${orderId}: ${(err as Error).message}`);
      await payRepo.update({ orderId }, {
        refundStatus: 'manual',
        refundAmount: amount,
        refundRaw: { reason, error: (err as Error).message },
      });
      await this.notifyBuyer(orderId, 'Refund belum berhasil. Admin akan menindaklanjuti.');
      return { mode: 'manual', status: 'manual' };
    }
  }

  private async notifyBuyer(orderId: string, body: string) {
    const rows = await this.ds.query(
      `SELECT buyer_id AS "buyerId" FROM orders WHERE id = $1`,
      [orderId],
    );
    if (rows[0]?.buyerId) {
      await this.notifications.create({
        userId: rows[0].buyerId,
        type: 'refund',
        title: 'Status refund',
        body,
        link: '/orders',
      });
    }
  }
}
