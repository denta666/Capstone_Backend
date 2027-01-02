import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, ILike, In } from 'typeorm';
import { OrderStatus, ProductReviewStatus, UserRole } from '../common/enums';
import { AdminAuditLog, Feedback, Order, Payment, Product, User } from '../entities';
import { toOrderDto } from '../orders/order.mapper';
import { toProductDto } from '../products/product.mapper';
import { toUserDto } from '../users/user.mapper';
import { PageQuery } from './dto';

const like = (q: string) => `%${q.replace(/[%_\\]/g, '\\$&')}%`;
const page = (q: PageQuery) => ({ take: q.limit ?? 20, skip: q.offset ?? 0 });

@Injectable()
export class AdminService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Angka ringkas untuk halaman Ringkasan. */
  async stats() {
    const q = <T = Record<string, unknown>>(sql: string): Promise<T[]> => this.ds.query(sql);

    const users = await q<{ role: string; n: number }>(`SELECT role, count(*)::int AS n FROM users GROUP BY role`);
    const [prod] = await q<{ total: number; listed: number }>(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE is_active AND stock > 0 AND review_status = 'approved')::int AS listed FROM products`);
    const orders = await q<{ status: string; n: number; sum: number }>(
      `SELECT status, count(*)::int AS n, COALESCE(sum(total), 0)::float8 AS sum FROM orders GROUP BY status`);
    const [apps] = await q<{ n: number }>(`SELECT count(*)::int AS n FROM seller_applications WHERE status = 'menunggu'`);
    const daily = await q(
      `SELECT to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS date,
              count(*)::int AS orders,
              COALESCE(sum(total) FILTER (WHERE status <> 'dibatalkan'), 0)::float8 AS gmv
         FROM orders WHERE created_at > now() - interval '7 days' GROUP BY 1 ORDER BY 1`);
    // Tampilkan refund yang masih menunggu hasil, termasuk pembatalan sebagian oleh penjual.
    const needRefund = await q(
      `SELECT o.id, o.recipient, o.created_at AS "createdAt",
              COALESCE(
                (SELECT SUM((item->>'amount')::int)::int
                   FROM jsonb_array_elements(
                     CASE WHEN jsonb_typeof(p.refund_raw->'requests') = 'array'
                       THEN p.refund_raw->'requests' ELSE '[]'::jsonb END
                   ) AS item
                  WHERE item->>'status' IN ('manual', 'processing')),
                p.refund_amount, o.total
              ) AS "refundAmount",
              COALESCE(p.refund_status, 'manual') AS "refundStatus"
         FROM orders o JOIN payments p ON p.order_id = o.id
        WHERE p.status = 'settlement'
          AND (
            p.refund_status IN ('manual', 'processing')
            OR (o.status = 'dibatalkan' AND p.refund_status IS NULL)
          )
        ORDER BY o.created_at DESC LIMIT 50`);

    const byRole = Object.fromEntries(users.map((u) => [u.role, u.n]));
    const byStatus = Object.fromEntries(orders.map((o) => [o.status, o.n]));
    return {
      users: { total: users.reduce((s, u) => s + u.n, 0), pembeli: byRole.pembeli ?? 0, penjual: byRole.penjual ?? 0, admin: byRole.admin ?? 0 },
      products: prod,
      orders: { total: orders.reduce((s, o) => s + o.n, 0), byStatus },
      /** Omzet = total pesanan berstatus selesai (termasuk ongkir). */
      revenue: orders.find((o) => o.status === OrderStatus.selesai)?.sum ?? 0,
      pendingApplications: apps.n,
      daily,
      needRefund,
    };
  }

  async users(q: PageQuery & { role?: UserRole }) {
    const where: FindOptionsWhere<User>[] = [];
    const base: FindOptionsWhere<User> = q.role ? { role: q.role } : {};
    if (q.q) where.push({ ...base, name: ILike(like(q.q)) }, { ...base, email: ILike(like(q.q)) });
    else where.push(base);
    const [rows, total] = await this.ds.getRepository(User).findAndCount({ where, order: { createdAt: 'DESC' }, ...page(q) });
    return { items: rows.map((u) => ({ ...toUserDto(u), createdAt: u.createdAt })), total };
  }

  async products(q: PageQuery & { status?: string }) {
    const qb = this.ds.getRepository(Product).createQueryBuilder('p').leftJoinAndSelect('p.owner', 'owner');
    if (q.q) qb.andWhere('(p.name ILIKE :s OR p.seller ILIKE :s)', { s: like(q.q) });
    if (q.status === 'listed') qb.andWhere('p.isActive = true AND p.stock > 0');
    if (q.status === 'inactive') qb.andWhere('p.isActive = false');
    if (q.status === 'empty') qb.andWhere('p.stock = 0');
    if (q.status === 'pending') qb.andWhere('p.reviewStatus = :reviewStatus', { reviewStatus: ProductReviewStatus.pending });
    const [rows, total] = await qb.orderBy('p.createdAt', 'DESC').addOrderBy('p.id', 'ASC').take(page(q).take).skip(page(q).skip).getManyAndCount();
    return { items: rows.map(toProductDto), total };
  }

  /** Moderasi: nonaktifkan produk yang melanggar (hilang dari marketplace, pemilik bisa mengaktifkan lagi). */
  async setProductActive(id: string, isActive: boolean) {
    const repo = this.ds.getRepository(Product);
    const p = await repo.findOne({ where: { id }, relations: { owner: true } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    if (isActive && p.reviewStatus !== ProductReviewStatus.approved) {
      throw new ConflictException('Produk harus disetujui melalui moderasi sebelum diaktifkan');
    }
    p.isActive = isActive;
    return toProductDto(await repo.save(p));
  }

  async reviewProduct(id: string, decision: 'approve' | 'reject') {
    const repo = this.ds.getRepository(Product);
    const p = await repo.findOne({ where: { id }, relations: { owner: true } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    if (p.reviewStatus !== ProductReviewStatus.pending) {
      throw new ConflictException('Produk tidak sedang menunggu verifikasi');
    }
    if (decision === 'approve' && !p.imageUrl) {
      throw new ConflictException('Penjual harus menambahkan foto sebelum produk dapat disetujui');
    }
    p.reviewStatus = decision === 'approve'
      ? ProductReviewStatus.approved
      : ProductReviewStatus.rejected;
    p.isActive = decision === 'approve';
    return toProductDto(await repo.save(p));
  }

  async orders(q: PageQuery & { status?: OrderStatus }) {
    const [rows, total] = await this.ds.getRepository(Order).findAndCount({
      where: q.status ? { status: q.status } : {}, relations: { items: true, buyer: true }, order: { createdAt: 'DESC' }, ...page(q),
    });
    const pays = rows.length ? await this.ds.getRepository(Payment).find({ where: { orderId: In(rows.map((o) => o.id)) } }) : [];
    const payBy = new Map(pays.map((p) => [p.orderId, p.status]));
    return { items: rows.map((o) => ({ ...toOrderDto(o), buyerName: o.buyer?.name, paymentStatus: payBy.get(o.id) ?? null })), total };
  }

  async feedback(q: PageQuery) {
    const [rows, total] = await this.ds.getRepository(Feedback).findAndCount({ order: { createdAt: 'DESC' }, ...page(q) });
    return { items: rows.map((f) => ({ id: f.id, email: f.email, rating: f.rating, category: f.category, message: f.message, screenshotUrl: f.screenshotUrl, createdAt: f.createdAt })), total };
  }

  async auditLogs(q: PageQuery) {
    const qb = this.ds.getRepository(AdminAuditLog).createQueryBuilder('a');
    if (q.q) qb.where('(a.adminEmail ILIKE :s OR a.path ILIKE :s OR a.method ILIKE :s)', { s: like(q.q) });
    const [rows, total] = await qb.orderBy('a.createdAt', 'DESC').take(page(q).take).skip(page(q).skip).getManyAndCount();
    return {
      items: rows.map((a) => ({
        id: a.id,
        adminId: a.adminId,
        adminEmail: a.adminEmail,
        method: a.method,
        path: a.path,
        statusCode: a.statusCode,
        body: a.body,
        ip: a.ip,
        createdAt: a.createdAt,
      })),
      total,
    };
  }
}
