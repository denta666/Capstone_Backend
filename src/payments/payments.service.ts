import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { OrderStatus, PaymentMethod, PaymentResult } from '../common/enums';
import { Order, Payment, User } from '../entities';
import { OrdersService } from '../orders/orders.service';
import { toOrderDto } from '../orders/order.mapper';
import { MidtransPaymentGateway, mapMidtransStatus, midtransSignature, safeEqualHex } from './midtrans-payment.gateway';
import { PaymentGateway } from './payment-gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { RefundService } from './refund.service';

@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly gateway: PaymentGateway,
    private readonly ordersSvc: OrdersService,
    private readonly notifications: NotificationsService,
    private readonly refunds: RefundService,
  ) {}

  /** Padanan PaymentSession di Flutter: { orderId, token, redirectUrl }. Idempoten selama pembayaran masih pending. */
  async createSession(buyer: User, orderId: string) {
    const order = await this.ordersSvc.findOwned(buyer, orderId);
    if (order.method === PaymentMethod.cod) throw new BadRequestException('Pesanan COD tidak perlu pembayaran online');
    if (order.status !== OrderStatus.menungguPembayaran) throw new ConflictException(`Pesanan berstatus ${order.status}, tidak bisa dibayar`);
    if (order.expiresAt && order.expiresAt.getTime() < Date.now()) throw new ConflictException('Batas waktu pembayaran sudah lewat');

    let pay = await this.payments.findOne({ where: { orderId } });
    if (!pay || !pay.snapToken) {
      const s = await this.gateway.createSession(order, buyer);
      pay = await this.payments.save(this.payments.create({
        ...(pay ?? {}), orderId, provider: this.gateway.provider, snapToken: s.token, redirectUrl: s.redirectUrl,
        status: PaymentResult.pending, grossAmount: order.total,
      }));
    }
    return { orderId, token: pay.snapToken, redirectUrl: pay.redirectUrl, provider: pay.provider, status: pay.status };
  }

  /** Terapkan hasil pembayaran ke pesanan. Aman dipanggil berulang (webhook Midtrans bisa dikirim ulang). */
  async applyResult(orderId: string, result: PaymentResult, grossAmount: number, raw: unknown) {
    return this.ds.transaction(async (m) => {
      const order = await this.ordersSvc.lockOrder(m, orderId);
      if (!order) return { applied: false, reason: 'order tidak ditemukan' };
      if (grossAmount !== order.total) {
        this.log.error(`Jumlah tidak cocok untuk ${orderId}: gateway=${grossAmount}, pesanan=${order.total}`);
        throw new BadRequestException('Jumlah pembayaran tidak cocok');
      }
      await m.update(Payment, { orderId }, { status: result, rawNotification: raw as object });

      if (result === PaymentResult.settlement) {
        if (order.status === OrderStatus.dibatalkan) {
          this.log.error(`PERLU REFUND: ${orderId} dibayar setelah dibatalkan`);
          await this.refunds.refundPaidOrder(
            orderId,
            order.total,
            'Pembayaran masuk setelah pesanan dibatalkan',
            `late-payment-${orderId}`,
          );
          return { applied: false, reason: 'pesanan sudah dibatalkan' };
        }
        const applied = await this.ordersSvc.markPaidInTx(m, order);
        if (applied) {
          await this.notifications.create({
            userId: order.buyerId,
            type: 'payment-settlement',
            title: 'Pembayaran berhasil',
            body: `Pembayaran pesanan ${order.id} diterima.`,
            link: '/orders',
          });
          const sellerIds = await m.query(
            `SELECT DISTINCT seller_id AS "sellerId" FROM seller_orders WHERE order_id = $1 AND seller_id IS NOT NULL`,
            [order.id],
          );
          await this.notifications.createMany(sellerIds.map((row: { sellerId: string }) => ({
            userId: row.sellerId,
            type: 'order-paid',
            title: 'Pesanan siap diproses',
            body: `Pembayaran pesanan ${order.id} telah diterima.`,
            link: '/seller/orders',
          })));
        }
        return { applied };
      }
      if (result === PaymentResult.denied || result === PaymentResult.cancelled || result === PaymentResult.expired) {
        if (order.status === OrderStatus.menungguPembayaran) {
          await this.ordersSvc.cancelInTx(m, order);
          return { applied: true };
        }
      }
      return { applied: false };
    });
  }

  /** Webhook Midtrans. Diverifikasi dengan signature_key = SHA512(order_id + status_code + gross_amount + ServerKey). */
  async handleMidtransNotification(body: Record<string, string>) {
    if (!(this.gateway instanceof MidtransPaymentGateway)) throw new NotFoundException();
    const { order_id, status_code, gross_amount, signature_key, transaction_status, fraud_status } = body ?? {};
    if (!order_id || !status_code || !gross_amount || !signature_key || !transaction_status) throw new BadRequestException('Payload tidak lengkap');

    const expected = midtransSignature(order_id, status_code, gross_amount, this.gateway.serverKey);
    if (!safeEqualHex(expected, String(signature_key))) {
      this.log.warn(`Signature webhook tidak valid untuk ${order_id}`);
      throw new ForbiddenException('Signature tidak valid');
    }
    if (!(await this.orders.exists({ where: { id: order_id } }))) {
      this.log.warn(`Webhook untuk pesanan tak dikenal: ${order_id} (mis. tes dari dashboard)`);
      return { ok: true };
    }
    const r = await this.applyResult(order_id, mapMidtransStatus(transaction_status, fraud_status), parseFloat(gross_amount), body);
    return { ok: true, ...r };
  }

  /** Tarik status langsung dari Midtrans (berguna saat webhook belum terjangkau, mis. di localhost). */
  async sync(buyer: User, orderId: string) {
    const order = await this.ordersSvc.findOwned(buyer, orderId);
    const st = await this.gateway.fetchStatus(order.id);
    if (st) await this.applyResult(order.id, st.result, st.grossAmount, st.raw);
    return toOrderDto(await this.ordersSvc.findOwned(buyer, orderId));
  }

  /** Hanya saat PAYMENT_PROVIDER=mock: meniru webhook supaya alur Flutter bisa diuji end-to-end. */
  async simulate(buyer: User, orderId: string, result: PaymentResult) {
    if (this.gateway.provider !== 'mock') throw new NotFoundException();
    const order = await this.ordersSvc.findOwned(buyer, orderId);
    if (!(await this.payments.exists({ where: { orderId } }))) throw new ConflictException('Buat sesi pembayaran dulu');
    await this.applyResult(orderId, result, order.total, { simulated: true, result });
    return toOrderDto(await this.ordersSvc.findOwned(buyer, orderId));
  }
}
