import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'crypto';
import { PaymentMethod, PaymentResult } from '../common/enums';
import { Order, User } from '../entities';
import { GatewaySession, GatewayStatus, PaymentGateway } from './payment-gateway';

/** Pemetaan metode di checkout Flutter ke channel Snap. Verifikasi daftar channel aktif di dashboard Midtrans-mu. */
const ENABLED_PAYMENTS: Record<string, string[]> = {
  [PaymentMethod.transferBank]: ['bca_va', 'bni_va', 'bri_va', 'permata_va', 'other_va'],
  [PaymentMethod.eWallet]: ['gopay', 'shopeepay'],
  [PaymentMethod.qris]: ['other_qris'],
};

/** transaction_status Midtrans -> PaymentResult. */
export function mapMidtransStatus(transactionStatus: string, fraudStatus?: string): PaymentResult {
  switch (transactionStatus) {
    case 'settlement': return PaymentResult.settlement;
    case 'capture': return fraudStatus === 'challenge' ? PaymentResult.pending : PaymentResult.settlement;
    case 'pending': return PaymentResult.pending;
    case 'cancel': return PaymentResult.cancelled;
    case 'expire': return PaymentResult.expired;
    case 'deny':
    case 'failure': return PaymentResult.denied;
    default: return PaymentResult.pending; // status tak dikenal: jangan dianggap lunas
  }
}

export function midtransSignature(orderId: string, statusCode: string, grossAmount: string, serverKey: string): string {
  return createHash('sha512').update(`${orderId}${statusCode}${grossAmount}${serverKey}`).digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8'), y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

@Injectable()
export class MidtransPaymentGateway extends PaymentGateway {
  readonly provider = 'midtrans';
  private readonly log = new Logger(MidtransPaymentGateway.name);

  constructor(private readonly config: ConfigService) { super(); }

  get serverKey(): string { return this.config.getOrThrow<string>('MIDTRANS_SERVER_KEY'); }
  private get prod(): boolean { return this.config.get('MIDTRANS_IS_PRODUCTION') === 'true'; }
  private get snapUrl() { return this.prod ? 'https://app.midtrans.com/snap/v1/transactions' : 'https://app.sandbox.midtrans.com/snap/v1/transactions'; }
  private get apiBase() { return this.prod ? 'https://api.midtrans.com/v2' : 'https://api.sandbox.midtrans.com/v2'; }
  private get auth() { return `Basic ${Buffer.from(`${this.serverKey}:`).toString('base64')}`; }

  async createSession(order: Order, buyer: User): Promise<GatewaySession> {
    const items = (order.items ?? []).map((i) => ({
      id: (i.productId ?? i.id).slice(0, 50), price: i.price, quantity: i.qty, name: i.name.slice(0, 50),
    }));
    if (order.shipping > 0) items.push({ id: 'ONGKIR', price: order.shipping, quantity: 1, name: `Ongkir ${order.courier}`.slice(0, 50) });

    // Midtrans menolak transaksi kalau jumlah item_details tidak sama dengan gross_amount.
    const sum = items.reduce((s, i) => s + i.price * i.quantity, 0);
    if (sum !== order.total) throw new BadGatewayException('Total pesanan tidak konsisten');

    const expiry = Math.max(1, Math.ceil(((order.expiresAt?.getTime() ?? Date.now() + 86_400_000) - Date.now()) / 60_000));
    const body = {
      transaction_details: { order_id: order.id, gross_amount: order.total },
      item_details: items,
      customer_details: {
        first_name: buyer.name.slice(0, 255), email: buyer.email, phone: order.phone,
        shipping_address: { first_name: order.recipient, phone: order.phone, address: order.address, city: order.city, country_code: 'IDN' },
      },
      enabled_payments: ENABLED_PAYMENTS[order.method],
      expiry: { unit: 'minutes', duration: expiry },
      ...(this.config.get('MIDTRANS_FINISH_URL') ? { callbacks: { finish: this.config.get('MIDTRANS_FINISH_URL') } } : {}),
    };

    const res = await this.call(this.snapUrl, { method: 'POST', body: JSON.stringify(body) });
    if (!res.token) throw new BadGatewayException('Midtrans tidak mengembalikan token');
    return { token: res.token as string, redirectUrl: (res.redirect_url as string) ?? null };
  }

  async fetchStatus(orderId: string): Promise<GatewayStatus | null> {
    const res = await this.call(`${this.apiBase}/${encodeURIComponent(orderId)}/status`, { method: 'GET' }, true);
    if (!res || res.status_code === '404') return null;
    return {
      result: mapMidtransStatus(String(res.transaction_status), res.fraud_status as string | undefined),
      grossAmount: parseFloat(String(res.gross_amount)),
      raw: res,
    };
  }

  private async call(url: string, init: { method: string; body?: string }, tolerate404 = false): Promise<Record<string, unknown>> {
    let r: Response;
    try {
      r = await fetch(url, {
        ...init, signal: AbortSignal.timeout(15_000),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: this.auth },
      });
    } catch (e) {
      this.log.error(`Midtrans tidak terjangkau: ${e}`);
      throw new BadGatewayException('Layanan pembayaran tidak terjangkau, coba lagi');
    }
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (tolerate404 && (r.status === 404 || json.status_code === '404')) return { status_code: '404' };
    if (!r.ok) {
      this.log.error(`Midtrans ${r.status}: ${JSON.stringify(json)}`);
      throw new BadGatewayException('Gagal membuat sesi pembayaran');
    }
    return json;
  }
}
