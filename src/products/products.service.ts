import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { Repository } from 'typeorm';
import { ProductReviewStatus } from '../common/enums';
import { newId } from '../common/id';
import { Product, User } from '../entities';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { CreateProductDto, ListProductsQuery, UpdateProductDto } from './dto';
import { toProductDto } from './product.mapper';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly repo: Repository<Product>,
    private readonly photoCheck: PhotoCheckService,
  ) {}

  /** Marketplace: hanya produk aktif dengan stok > 0. */
  async listPublic(q: ListProductsQuery) {
    const qb = this.repo.createQueryBuilder('p').leftJoinAndSelect('p.owner', 'owner')
      .where('p.isActive = true AND p.stock > 0 AND p.reviewStatus = :reviewStatus', { reviewStatus: ProductReviewStatus.approved });
    if (q.category) qb.andWhere('p.category = :cat', { cat: q.category });
    if (q.q) qb.andWhere('(p.name ILIKE :s OR p.seller ILIKE :s OR p.description ILIKE :s)', { s: `%${q.q.replace(/[%_\\]/g, '\\$&')}%` });
    switch (q.sort) {
      case 'price_asc': qb.orderBy('p.price', 'ASC'); break;
      case 'price_desc': qb.orderBy('p.price', 'DESC'); break;
      case 'rating': qb.orderBy('p.rating', 'DESC').addOrderBy('p.reviews', 'DESC'); break;
      default: qb.orderBy('p.createdAt', 'ASC');
    }
    qb.addOrderBy('p.id', 'ASC').take(q.limit ?? 50).skip(q.offset ?? 0);
    const [items, total] = await qb.getManyAndCount();
    return { items: items.map(toProductDto), total };
  }

  async featured() {
    const items = await this.repo.createQueryBuilder('p').leftJoinAndSelect('p.owner', 'owner')
      .where('p.isActive = true AND p.stock > 0 AND p.reviewStatus = :reviewStatus', { reviewStatus: ProductReviewStatus.approved })
      .orderBy('p.createdAt', 'ASC').addOrderBy('p.id', 'ASC').take(6).getMany();
    return items.map(toProductDto);
  }

  async getVisible(id: string, viewer?: User) {
    const p = await this.repo.findOne({ where: { id }, relations: { owner: true } });
    const isOwner = !!viewer && p?.ownerId === viewer.id;
    const isListed = p?.isActive && p.stock > 0 && p.reviewStatus === ProductReviewStatus.approved;
    if (!p || (!isListed && !isOwner)) throw new NotFoundException('Produk tidak ditemukan');
    return toProductDto(p);
  }

  // ---------- penjual ----------

  async listOwned(user: User) {
    const items = await this.repo.find({ where: { ownerId: user.id }, relations: { owner: true }, order: { createdAt: 'DESC' } });
    return items.map(toProductDto);
  }

  async create(user: User, dto: CreateProductDto) {
    const reviewStatus = await this.classifyProductImage(dto.imageUrl);
    const store = await this.storeName(user);
    const saved = await this.repo.save(this.repo.create({
      id: newId('p'), ownerId: user.id, seller: store, rating: 0, reviews: 0,
      reviewStatus, isActive: reviewStatus === ProductReviewStatus.approved,
      name: dto.name, category: dto.category, price: dto.price, unit: dto.unit, stock: dto.stock,
      location: dto.location, description: dto.description, imageUrl: dto.imageUrl ?? null,
    }));
    return this.get(saved.id);
  }

  async update(user: User, id: string, dto: UpdateProductDto) {
    const p = await this.owned(user, id);
    const priorReviewStatus = p.reviewStatus;
    if (dto.imageUrl !== undefined) {
      const reviewStatus = await this.classifyProductImage(dto.imageUrl);
      p.imageUrl = dto.imageUrl;
      p.reviewStatus = reviewStatus;
      if (reviewStatus === ProductReviewStatus.pending) p.isActive = false;
      else if (priorReviewStatus !== ProductReviewStatus.approved) p.isActive = true;
    }
    Object.assign(p, {
      name: dto.name, category: dto.category, price: dto.price, unit: dto.unit, stock: dto.stock,
      location: dto.location, description: dto.description,
    });
    if (dto.isActive !== undefined && dto.imageUrl === undefined) {
      if (dto.isActive && p.reviewStatus !== ProductReviewStatus.approved) {
        throw new ForbiddenException('Produk harus disetujui admin sebelum dapat diaktifkan');
      }
      p.isActive = dto.isActive;
    }
    await this.repo.save(p);
    return this.get(id);
  }

  async setStock(user: User, id: string, stock: number) {
    const p = await this.owned(user, id);
    p.stock = stock;
    await this.repo.save(p);
    return this.get(id);
  }

  async setActive(user: User, id: string, isActive: boolean) {
    const p = await this.owned(user, id);
    if (isActive && p.reviewStatus !== ProductReviewStatus.approved) {
      throw new ForbiddenException('Produk harus disetujui admin sebelum dapat diaktifkan');
    }
    p.isActive = isActive;
    await this.repo.save(p);
    return this.get(id);
  }

  async remove(user: User, id: string) {
    await this.repo.remove(await this.owned(user, id));
  }

  private async get(id: string) {
    return toProductDto(await this.repo.findOneOrFail({ where: { id }, relations: { owner: true } }));
  }

  private async owned(user: User, id: string) {
    const p = await this.repo.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    if (p.ownerId !== user.id) throw new ForbiddenException('Produk ini bukan milikmu');
    return p;
  }

  /** Nama toko dari pengajuan penjual yang disetujui; kalau tidak ada, nama akun. */
  private async storeName(user: User): Promise<string> {
    const row = await this.repo.manager.query(
      `SELECT store_name FROM seller_applications WHERE user_id = $1 AND status = 'disetujui' LIMIT 1`, [user.id]);
    return row[0]?.store_name ?? user.name;
  }

  private async classifyProductImage(imageUrl?: string | null): Promise<ProductReviewStatus> {
    if (imageUrl == null) return ProductReviewStatus.pending;
    const match = /^\/uploads\/(product-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp))$/i.exec(imageUrl);
    if (!match) {
      throw new BadRequestException('Foto produk harus diunggah melalui endpoint foto produk EcoHome');
    }
    const path = join(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads', match[1]);
    let buffer: Buffer;
    try {
      buffer = await readFile(path);
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        throw new BadRequestException('Foto produk tidak ditemukan; unggah ulang foto tersebut');
      }
      throw error;
    }
    const result = await this.photoCheck.check(buffer);
    if (result.decision === 'bukan_kompos') {
      throw new BadRequestException('Foto tidak lolos pemeriksaan kompos; gunakan foto produk kompos');
    }
    return result.decision === 'kompos'
      ? ProductReviewStatus.approved
      : ProductReviewStatus.pending;
  }
}
