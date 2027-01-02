import { createHash } from 'crypto';
import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Payment } from '../entities';
import { NotificationsService } from '../notifications/notifications.service';

type RefundRequest = {
  requestKey: string;
  refundKey: string;
  amount: number;
  reason: string;
  status: 'processing' | 'succeeded' | 'manual';
  raw?: unknown;
  error?: string;
};

type RefundOutcome = {
  mode: 'automatic' | 'manual';
  status: string;
  shouldNotify?: string;
  shouldSend?: boolean;
};

function readRequests(raw: unknown): RefundRequest[] {
  if (!raw || typeof raw !== 'object' || !('requests' in raw) || !Array.isArray(raw.requests)) {
    return [];
  }
  return raw.requests.filter((item): item is RefundRequest =>
    typeof item === 'object' &&
    item !== null &&
    'requestKey' in item &&
    typeof item.requestKey === 'string' &&
    'refundKey' in item &&
    typeof item.refundKey === 'string' &&
    'amount' in item &&
    typeof item.amount === 'number' &&
    'reason' in item &&
    typeof item.reason === 'string' &&
    'status' in item &&
    (item.status === 'processing' || item.status === 'succeeded' || item.status === 'manual'),
  );
}

@Injectable()
export class RefundService {
  private readonly log = new Logger(RefundService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  async refundPaidOrder(
    orderId: string,
    amount: number,
    reason: string,
    requestKey: string,
  ): Promise<{ mode: 'automatic' | 'manual'; status: string }> {
    if (!Number.isSafeInteger(amount) || amount <= 0 || !requestKey.trim()) {
      throw new BadRequestException('Permintaan refund tidak valid');
    }

    const refundKey = `ecohome-${createHash('sha256').update(`${orderId}:${requestKey}`).digest('hex').slice(0, 32)}`;
    const reservation = await this.ds.transaction(async (m) => {
      const pay = await m.findOne(Payment, {
        where: { orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!pay || pay.status !== 'settlement') {
        return { outcome: { mode: 'manual', status: 'not-paid' } as RefundOutcome };
      }

      const requests = readRequests(pay.refundRaw);
      if (
        requests.length === 0 &&
        ((pay.refundAmount ?? 0) > 0 ||
          ['succeeded', 'refunded', 'manual', 'processing', 'partial'].includes(pay.refundStatus ?? ''))
      ) {
        requests.push({
          requestKey: 'legacy',
          refundKey: 'legacy',
          amount: pay.refundAmount ?? pay.grossAmount,
          reason: 'Legacy refund record',
          status: ['succeeded', 'refunded', 'partial'].includes(pay.refundStatus ?? '')
            ? 'succeeded'
            : 'manual',
        });
      }

      const existing = requests.find((request) => request.requestKey === requestKey);
      if (existing) {
        if (existing.amount !== amount) {
          throw new ConflictException('Kunci idempotensi refund sudah dipakai dengan jumlah berbeda');
        }
        return {
          outcome: {
            mode: existing.status === 'manual' ? 'manual' : 'automatic',
            status: existing.status,
          } as RefundOutcome,
        };
      }

      const reserved = requests.reduce((sum, request) => sum + request.amount, 0);
      if (amount > pay.grossAmount - reserved) {
        if (reserved >= pay.grossAmount) {
          const status = this.aggregateStatus(requests, pay.grossAmount) ?? 'succeeded';
          return {
            outcome: {
              mode: status === 'manual' ? 'manual' : 'automatic',
              status,
            } as RefundOutcome,
          };
        }
        throw new ConflictException('Jumlah refund melebihi sisa pembayaran');
      }

      const provider = this.config.get('PAYMENT_PROVIDER');
      const key = this.config.get<string>('MIDTRANS_SERVER_KEY')?.trim();
      const isMidtrans = provider === 'midtrans';
      const request: RefundRequest = {
        requestKey,
        refundKey,
        amount,
        reason,
        status: isMidtrans && key ? 'processing' : isMidtrans ? 'manual' : 'succeeded',
      };
      requests.push(request);
      pay.refundAmount = reserved + amount;
      pay.refundStatus = this.aggregateStatus(requests, pay.grossAmount);
      pay.refundRaw = { requests };
      if (request.status === 'succeeded' && pay.refundAmount >= pay.grossAmount) {
        pay.refundedAt = new Date();
      }
      await m.save(Payment, pay);

      if (request.status === 'processing') {
        return {
          payId: pay.id,
          requestKey,
          refundKey,
          amount,
          reason,
          outcome: { mode: 'automatic', status: 'processing', shouldSend: true } as RefundOutcome,
        };
      }
      return {
        outcome: {
          mode: request.status === 'manual' ? 'manual' : 'automatic',
          status: request.status,
          shouldNotify: request.status === 'manual'
            ? 'Pesanan dibatalkan. Refund memerlukan tindak lanjut manual.'
            : 'Pembayaran pesanan berhasil direfund.',
        } as RefundOutcome,
      };
    });

    const outcome = reservation.outcome;
    if (!outcome.shouldSend) {
      if (outcome.shouldNotify) await this.notifyBuyer(orderId, outcome.shouldNotify);
      return { mode: outcome.mode, status: outcome.status };
    }

    const key = this.config.get<string>('MIDTRANS_SERVER_KEY')?.trim();
    if (!key) throw new ConflictException('Kunci Midtrans tidak tersedia untuk refund yang sedang diproses');
    const prod = this.config.get('MIDTRANS_IS_PRODUCTION') === 'true';
    const base = prod ? 'https://api.midtrans.com/v2' : 'https://api.sandbox.midtrans.com/v2';
    let raw: unknown;
    try {
      const res = await fetch(`${base}/${encodeURIComponent(orderId)}/refund`, {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        },
        body: JSON.stringify({
          refund_key: reservation.refundKey,
          amount: reservation.amount,
          reason: reservation.reason,
        }),
      });
      raw = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(JSON.stringify(raw));
    } catch (error) {
      this.log.error(`Refund Midtrans gagal untuk ${orderId}: ${(error as Error).message}`);
      await this.updateRequest(orderId, reservation.requestKey!, 'manual', {
        error: (error as Error).message,
      });
      await this.notifyBuyer(orderId, 'Refund belum terkonfirmasi. Admin akan menindaklanjuti.');
      return { mode: 'manual', status: 'manual' };
    }

    await this.updateRequest(orderId, reservation.requestKey!, 'succeeded', { raw });
    await this.notifyBuyer(orderId, 'Bagian pembayaran yang dibatalkan berhasil direfund.');
    return { mode: 'automatic', status: 'succeeded' };
  }

  private aggregateStatus(requests: RefundRequest[], grossAmount: number): string | null {
    if (requests.some((request) => request.status === 'manual')) return 'manual';
    if (requests.some((request) => request.status === 'processing')) return 'processing';
    const refunded = requests.reduce((sum, request) => sum + request.amount, 0);
    if (refunded >= grossAmount) return 'succeeded';
    return refunded > 0 ? 'partial' : null;
  }

  private async updateRequest(
    orderId: string,
    requestKey: string,
    status: RefundRequest['status'],
    result: { raw?: unknown; error?: string },
  ) {
    await this.ds.transaction(async (m) => {
      const pay = await m.findOne(Payment, {
        where: { orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!pay) throw new ConflictException('Pembayaran tidak ditemukan saat memperbarui refund');
      const requests = readRequests(pay.refundRaw);
      const request = requests.find((item) => item.requestKey === requestKey);
      if (!request) throw new ConflictException('Catatan refund tidak ditemukan');
      request.status = status;
      if (result.raw !== undefined) request.raw = result.raw;
      if (result.error !== undefined) request.error = result.error;
      pay.refundStatus = this.aggregateStatus(requests, pay.grossAmount);
      pay.refundAmount = requests.reduce((sum, item) => sum + item.amount, 0);
      pay.refundRaw = { requests };
      if (status === 'succeeded' && pay.refundAmount >= pay.grossAmount) {
        pay.refundedAt = new Date();
      }
      await m.save(Payment, pay);
    });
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
