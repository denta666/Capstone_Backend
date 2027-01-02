import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { SellerOrderStatus } from '../common/enums';
import { num } from '../config/env';
import { SellerOrder, User } from '../entities';
import { toSellerOrderDto } from './order.mapper';
import { OrdersService } from './orders.service';
import { ConfigService } from '@nestjs/config';
import { RefundService } from '../payments/refund.service';
import { NotificationsService } from '../notifications/notifications.service';

const REL = { items: true, order: true, seller: true } as const;

/** Urutan yang diizinkan, sama dengan tombol di seller_order_detail_screen.dart. */
const NEXT: Partial<Record<SellerOrderStatus, SellerOrderStatus[]>> = {
  [SellerOrderStatus.baru]: [SellerOrderStatus.diproses, SellerOrderStatus.dibatalkan],
  [SellerOrderStatus.diproses]: [SellerOrderStatus.dikirim, SellerOrderStatus.dibatalkan],
  [SellerOrderStatus.dikirim]: [SellerOrderStatus.selesai],
};

@Injectable()
export class SellerOrdersService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(SellerOrder) private readonly repo: Repository<SellerOrder>,
    private readonly orders: OrdersService,
    private readonly config: ConfigService,
    private readonly refunds: RefundService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(seller: User) {
    const rows = await this.repo.find({
      where: { sellerId: seller.id, status: Not(SellerOrderStatus.menunggu) }, relations: REL, order: { createdAt: 'DESC' },
    });
    return rows.map(toSellerOrderDto);
  }

  async get(seller: User, id: string) {
    const s = await this.repo.findOne({ where: { id }, relations: REL });
    this.orders.assertSeller(s, seller);
    return toSellerOrderDto(s);
  }

  async updateStatus(seller: User, id: string, next: SellerOrderStatus) {
    let refundRequested = false;
    await this.ds.transaction(async (m) => {
      const head = await m.findOne(SellerOrder, { where: { id } });
      if (!head || head.sellerId !== seller.id) throw new NotFoundException('Pesanan tidak ditemukan');
      const order = await this.orders.lockOrder(m, head.orderId); // kunci pesanan dulu
      const s = await m.findOneOrFail(SellerOrder, { where: { id }, lock: { mode: 'pessimistic_write' } });
      this.orders.assertSeller(s, seller);
      if (!NEXT[s.status]?.includes(next)) {
        throw new ConflictException(`Status tidak bisa diubah dari "${s.status}" ke "${next}"`);
      }
      if (next === SellerOrderStatus.dibatalkan) await this.orders.restockInTx(m, [s.id]);
      if (next === SellerOrderStatus.dibatalkan && order?.method !== 'cod') refundRequested = true;
      s.status = next;
      if (next === SellerOrderStatus.selesai) s.completedAt = new Date();
      await m.save(SellerOrder, s);
      await this.orders.recomputeInTx(m, order!);
    });
    if (refundRequested) {
      const head = await this.repo.findOne({ where: { id }, relations: REL });
      if (head?.order) {
        const subtotal = (head.items ?? []).reduce((sum, item) => sum + item.price * item.qty, 0);
        const refundAmount = subtotal + head.shipping;
        await this.refunds.refundPaidOrder(
          head.orderId,
          refundAmount,
          'Pesanan dibatalkan oleh penjual',
          `seller-order-${head.id}`,
        );
      }
    }
    const head = await this.repo.findOne({ where: { id }, relations: REL });
    if (head?.order?.buyerId) {
      await this.notifications.create({
        userId: head.order.buyerId,
        type: 'order-status',
        title: 'Status pesanan diperbarui',
        body: `Pesanan ${head.orderId} sekarang berstatus ${next}.`,
        link: '/orders',
      });
      await this.notifications.create({
        userId: seller.id,
        type: 'order-status',
        title: 'Pesanan diperbarui',
        body: `Pesanan ${head.orderId} sekarang berstatus ${next}.`,
        link: '/seller/orders',
      });
    }
    return this.get(seller, id);
  }

  /** Ringkasan untuk layar laporan penjual. Pendapatan = subtotal produk dari pesanan Selesai (tanpa ongkir). */
  async report(seller: User, days = 7) {
    const rows = (await this.repo.find({ where: { sellerId: seller.id, status: Not(SellerOrderStatus.menunggu) }, relations: REL }))
      .map(toSellerOrderDto);
    const offsetMs = num(this.config.get('REPORT_TZ_OFFSET_MINUTES'), 420) * 60_000; // default WIB
    const dayKey = (d: Date | string) => new Date(new Date(d).getTime() + offsetMs).toISOString().slice(0, 10);

    const todayKey = dayKey(new Date());
    const startKey = days > 0 ? dayKey(new Date(Date.now() - (days - 1) * 86_400_000)) : '0000-00-00';
    const inPeriod = rows.filter((r) => dayKey(r.date) >= startKey);
    const done = inPeriod.filter((r) => r.status === SellerOrderStatus.selesai);

    const daily: { date: string; revenue: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const key = dayKey(new Date(Date.now() - i * 86_400_000));
      daily.push({ date: key, revenue: rows.filter((r) => r.status === SellerOrderStatus.selesai && dayKey(r.date) === key).reduce((s, r) => s + r.subtotal, 0) });
    }

    const byProduct = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const r of done) for (const l of r.lines) {
      const a = byProduct.get(l.name) ?? { name: l.name, qty: 0, revenue: 0 };
      a.qty += l.qty; a.revenue += l.qty * l.price;
      byProduct.set(l.name, a);
    }

    return {
      days, today: todayKey,
      revenue: done.reduce((s, r) => s + r.subtotal, 0),
      itemsSold: done.reduce((s, r) => s + r.itemCount, 0),
      completedOrders: done.length,
      cancelledOrders: inPeriod.filter((r) => r.status === SellerOrderStatus.dibatalkan).length,
      newOrders: rows.filter((r) => r.status === SellerOrderStatus.baru).length,
      daily,
      topProducts: [...byProduct.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    };
  }
}
