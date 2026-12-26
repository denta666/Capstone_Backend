import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { OrderStatus } from '../common/enums';
import { newId } from '../common/id';
import { Order, OrderItem, Product, Review, User } from '../entities';

export class CreateReviewDto {
  @IsString() orderId!: string;
  @Type(() => Number) @IsInt() @Min(1, { message: 'Pilih rating 1 sampai 5' }) @Max(5, { message: 'Pilih rating 1 sampai 5' }) rating!: number;
  @IsOptional() @IsString() @MaxLength(1000) comment?: string;
}

/** "Denta Adi Ramadhani" -> "Denta A." (sama dengan maskedName di Flutter). */
export function maskedName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Pengguna';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

@Injectable()
export class ReviewsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async list(productId: string) {
    const rows = await this.ds.getRepository(Review).find({ where: { productId }, order: { createdAt: 'DESC' } });
    return rows.map((r) => ({
      id: r.id, productId: r.productId, orderId: r.orderId, authorName: maskedName(r.authorName),
      rating: r.rating, comment: r.comment, date: r.createdAt,
    }));
  }

  /** Hanya pembeli dari pesanan berstatus selesai yang memuat produk itu, satu ulasan per (pesanan, produk). */
  async create(user: User, productId: string, dto: CreateReviewDto) {
    return this.ds.transaction(async (m) => {
      const product = await m.createQueryBuilder(Product, 'p').setLock('pessimistic_write').where('p.id = :id', { id: productId }).getOne();
      if (!product) throw new NotFoundException('Produk tidak ditemukan');

      const order = await m.findOne(Order, { where: { id: dto.orderId } });
      if (!order || order.buyerId !== user.id) throw new NotFoundException('Pesanan tidak ditemukan');
      if (order.status !== OrderStatus.selesai) throw new ForbiddenException('Ulasan hanya bisa diberikan setelah pesanan selesai');
      if (!(await m.exists(OrderItem, { where: { orderId: order.id, productId } }))) {
        throw new ForbiddenException('Produk ini tidak ada di pesananmu');
      }
      if (await m.exists(Review, { where: { authorId: user.id, orderId: order.id, productId } })) {
        throw new ConflictException('Kamu sudah mengulas produk ini untuk pesanan tersebut');
      }

      const review = await m.save(Review, m.create(Review, {
        id: newId('rv'), productId, orderId: order.id, authorId: user.id, authorName: user.name,
        rating: dto.rating, comment: (dto.comment ?? '').trim(),
      }));

      // Rata-rata berjalan, sama dengan ProductRepository.applyReview di Flutter.
      const n = product.reviews + 1;
      product.rating = Math.round(((product.rating * product.reviews + dto.rating) / n) * 100) / 100;
      product.reviews = n;
      await m.save(Product, product);

      return { id: review.id, productId, orderId: order.id, authorName: maskedName(user.name), rating: review.rating, comment: review.comment, date: review.createdAt };
    });
  }
}
