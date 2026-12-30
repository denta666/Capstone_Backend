import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException,
  OnModuleDestroy, OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThan, Repository } from 'typeorm';
import { COURIERS, OrderStatus, PaymentMethod, PaymentResult, SellerOrderStatus } from '../common/enums';
import { newOrderId } from '../common/id';
import { num } from '../config/env';
import { Order, OrderItem, Product, SellerOrder, User } from '../entities';
import { CreateOrderDto } from './dto';
import { toOrderDto } from './order.mapper';
import { NotificationsService } from '../notifications/notifications.service';

const ORDER_RELATIONS = { items: true, buyer: true, sellerOrders: true } as const;

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OrdersService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- buat pesanan

  async create(buyer: User, dto: CreateOrderDto) {
    const courier = COURIERS[dto.courier];
    if (!courier) throw new BadRequestException('Kurir tidak dikenal');
    if (!courier.pickup && (!dto.address || !dto.city)) {
      throw new BadRequestException('Alamat dan kota wajib diisi untuk pengiriman');
    }

    // Gabungkan item duplikat.
    const qtyById = new Map<string, number>();
    for (const i of dto.items) qtyById.set(i.productId, (qtyById.get(i.productId) ?? 0) + i.qty);

    const id = await this.ds.transaction(async (m) => {
      // Kunci baris produk (urut id, mencegah deadlock) lalu cek stok dan kurangi.
      const products = await m.createQueryBuilder(Product, 'p').setLock('pessimistic_write')
        .where('p.id IN (:...ids)', { ids: [...qtyById.keys()] }).orderBy('p.id').getMany();
      const byId = new Map(products.map((p) => [p.id, p]));

      for (const [pid, qty] of qtyById) {
        const p = byId.get(pid);
        if (!p || !p.isActive) throw new ConflictException(`Produk tidak tersedia (${pid})`);
        if (p.ownerId === buyer.id) throw new BadRequestException(`Kamu tidak bisa membeli produkmu sendiri (${p.name})`);
        if (p.stock < qty) throw new ConflictException(`Stok ${p.name} tidak cukup (tersisa ${p.stock})`);
      }
      for (const [pid, qty] of qtyById) {
        await m.decrement(Product, { id: pid }, 'stock', qty);
      }

      // Kelompokkan per penjual.
      const groups = new Map<string, { sellerId: string | null; lines: { p: Product; qty: number }[] }>();
      for (const [pid, qty] of qtyById) {
        const p = byId.get(pid)!;
        const key = p.ownerId ?? '__none__';
        if (!groups.has(key)) groups.set(key, { sellerId: p.ownerId, lines: [] });
        groups.get(key)!.lines.push({ p, qty });
      }

      const subtotal = [...qtyById].reduce((s, [pid, qty]) => s + byId.get(pid)!.price * qty, 0);
      const online = dto.method !== PaymentMethod.cod;
      const expiryMin = num(this.config.get('PAYMENT_EXPIRY_MINUTES'), 1440);

      const order = await m.save(Order, m.create(Order, {
        id: newOrderId(), buyerId: buyer.id,
        status: online ? OrderStatus.menungguPembayaran : OrderStatus.diproses,
        subtotal, shipping: courier.fee, total: subtotal + courier.fee,
        courier: dto.courier, method: dto.method,
        recipient: dto.recipient, phone: dto.phone,
        address: courier.pickup ? '' : dto.address!, city: courier.pickup ? '' : dto.city!,
        note: dto.note || null,
        expiresAt: online ? new Date(Date.now() + expiryMin * 60_000) : null,
      }));

      let n = 0;
      for (const g of groups.values()) {
        n += 1;
        const so = await m.save(SellerOrder, m.create(SellerOrder, {
          id: `${order.id}-${n}`, orderId: order.id, sellerId: g.sellerId,
          status: online ? SellerOrderStatus.menunggu : SellerOrderStatus.baru,
          shipping: n === 1 ? courier.fee : 0,
        }));
        await m.save(OrderItem, g.lines.map(({ p, qty }) => m.create(OrderItem, {
          orderId: order.id, sellerOrderId: so.id, productId: p.id, name: p.name, unit: p.unit, qty, price: p.price,
        })));
      }
      return order.id;
    });

    const created = await this.orders.findOneOrFail({ where: { id }, relations: ORDER_RELATIONS });
    await this.notifications.create({
      userId: buyer.id,
      type: 'order-created',
      title: 'Pesanan dibuat',
      body: `Pesanan ${id} berhasil dibuat.`,
      link: '/orders',
    });
    const sellerIds = [...new Set(created.sellerOrders?.map((s) => s.sellerId).filter((x): x is string => !!x) ?? [])];
    await this.notifications.createMany(sellerIds.map((sellerId) => ({
      userId: sellerId,
      type: 'order-new',
      title: 'Pesanan baru',
      body: `Pesanan ${id} masuk untuk diproses.`,
      link: '/seller/orders',
    })));
    return toOrderDto(created);
  }

  // ---------------------------------------------------------------- baca

  async listMine(buyer: User) {
    const rows = await this.orders.find({ where: { buyerId: buyer.id }, relations: ORDER_RELATIONS, order: { createdAt: 'DESC' } });
    return rows.map(toOrderDto);
  }

  async getMine(buyer: User, id: string) {
    return toOrderDto(await this.findOwned(buyer, id));
  }

  async findOwned(buyer: User, id: string): Promise<Order> {
    const o = await this.orders.findOne({ where: { id }, relations: ORDER_RELATIONS });
    // 404 (bukan 403) supaya id pesanan orang lain tidak bisa ditebak.
    if (!o || o.buyerId !== buyer.id) throw new NotFoundException('Pesanan tidak ditemukan');
    return o;
  }

  // ---------------------------------------------------------------- pembatalan oleh pembeli

  async cancelByBuyer(buyer: User, id: string) {
    await this.ds.transaction(async (m) => {
      const o = await this.lockOrder(m, id);
      if (!o || o.buyerId !== buyer.id) throw new NotFoundException('Pesanan tidak ditemukan');
      const sellerOrders = await m.find(SellerOrder, { where: { orderId: id } });
      const pendingPayment = o.status === OrderStatus.menungguPembayaran;
      const codNotStarted = o.method === PaymentMethod.cod && o.status === OrderStatus.diproses
        && sellerOrders.every((s) => s.status === SellerOrderStatus.baru);
      if (!pendingPayment && !codNotStarted) {
        throw new ConflictException('Pesanan sudah diproses dan tidak bisa dibatalkan');
      }
      await this.cancelInTx(m, o);
      if (pendingPayment) {
        await m.query(`UPDATE payments SET status = $2, updated_at = now() WHERE order_id = $1 AND status = 'pending'`, [id, PaymentResult.cancelled]);
      }
    });
    return this.getMine(buyer, id);
  }

  // ---------------------------------------------------------------- transisi status (dipakai juga oleh payments & penjual)

  /** Kunci baris pesanan. Selalu kunci pesanan DULU sebelum seller_orders agar urutan kunci konsisten. */
  lockOrder(m: EntityManager, id: string) {
    return m.findOne(Order, { where: { id }, lock: { mode: 'pessimistic_write' } });
  }

  /** Pembayaran berhasil: menungguPembayaran -> diproses, bagian penjual menjadi `baru`. */
  async markPaidInTx(m: EntityManager, o: Order): Promise<boolean> {
    if (o.status !== OrderStatus.menungguPembayaran) return false;
    o.status = OrderStatus.diproses;
    o.paidAt = new Date();
    await m.save(Order, o);
    await m.update(SellerOrder, { orderId: o.id, status: SellerOrderStatus.menunggu }, { status: SellerOrderStatus.baru });
    return true;
  }

  /** Batalkan seluruh pesanan dan kembalikan stok. Idempoten. */
  async cancelInTx(m: EntityManager, o: Order): Promise<void> {
    if (o.status === OrderStatus.dibatalkan) return;
    const sellerOrders = await m.find(SellerOrder, { where: { orderId: o.id } });
    const toRestock = sellerOrders.filter((s) => s.status !== SellerOrderStatus.dibatalkan).map((s) => s.id);
    await this.restockInTx(m, toRestock);
    await m.update(SellerOrder, { orderId: o.id }, { status: SellerOrderStatus.dibatalkan });
    o.status = OrderStatus.dibatalkan;
    await m.save(Order, o);
  }

  async restockInTx(m: EntityManager, sellerOrderIds: string[]) {
    if (!sellerOrderIds.length) return;
    const items = await m.find(OrderItem, { where: { sellerOrderId: In(sellerOrderIds) } });
    for (const i of items) {
      if (i.productId) await m.increment(Product, { id: i.productId }, 'stock', i.qty);
    }
  }

  /** Status pesanan pembeli diturunkan dari status bagian-bagian penjual. */
  async recomputeInTx(m: EntityManager, o: Order) {
    if (o.status === OrderStatus.menungguPembayaran) return;
    const parts = await m.find(SellerOrder, { where: { orderId: o.id } });
    const active = parts.filter((s) => s.status !== SellerOrderStatus.dibatalkan);
    let next: OrderStatus;
    if (active.length === 0) next = OrderStatus.dibatalkan;
    else if (active.every((s) => s.status === SellerOrderStatus.selesai)) next = OrderStatus.selesai;
    else if (active.some((s) => s.status === SellerOrderStatus.dikirim || s.status === SellerOrderStatus.selesai)) next = OrderStatus.dikirim;
    else next = OrderStatus.diproses;
    if (next !== o.status) {
      o.status = next;
      await m.save(Order, o);
    }
  }

  // ---------------------------------------------------------------- pesanan kedaluwarsa

  onModuleInit() {
    const every = num(this.config.get('ORDER_SWEEP_SECONDS'), 60) * 1000;
    this.timer = setInterval(() => void this.expireOverdue().catch((e) => this.log.error(`Sweeper gagal: ${e}`)), every);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Batalkan pesanan online yang tidak dibayar sampai batas waktu, lalu kembalikan stok. */
  async expireOverdue(): Promise<number> {
    const due = await this.orders.find({
      where: { status: OrderStatus.menungguPembayaran, expiresAt: LessThan(new Date()) }, select: { id: true }, take: 100,
    });
    let count = 0;
    for (const { id } of due) {
      await this.ds.transaction(async (m) => {
        const o = await this.lockOrder(m, id);
        if (!o || o.status !== OrderStatus.menungguPembayaran) return; // sudah dibayar/dibatalkan sementara itu
        await this.cancelInTx(m, o);
        await m.query(`UPDATE payments SET status = $2, updated_at = now() WHERE order_id = $1 AND status = 'pending'`, [id, PaymentResult.expired]);
        count += 1;
      });
    }
    if (count) this.log.log(`${count} pesanan kedaluwarsa dibatalkan, stok dikembalikan`);
    return count;
  }

  assertSeller(s: SellerOrder | null, user: User): asserts s is SellerOrder {
    if (!s || s.sellerId !== user.id) throw new NotFoundException('Pesanan tidak ditemukan');
    if (s.status === SellerOrderStatus.menunggu) throw new ForbiddenException('Pesanan belum dibayar');
  }
}
