import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { newId } from '../common/id';
import { Product, User } from '../entities';
import { CreateProductDto, ListProductsQuery, UpdateProductDto } from './dto';
import { toProductDto } from './product.mapper';

@Injectable()
export class ProductsService {
  constructor(@InjectRepository(Product) private readonly repo: Repository<Product>) {}

  /** Marketplace: hanya produk aktif dengan stok > 0. */
  async listPublic(q: ListProductsQuery) {
    const qb = this.repo.createQueryBuilder('p').leftJoinAndSelect('p.owner', 'owner').where('p.isActive = true AND p.stock > 0');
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
      .where('p.isActive = true AND p.stock > 0').orderBy('p.createdAt', 'ASC').addOrderBy('p.id', 'ASC').take(6).getMany();
    return items.map(toProductDto);
  }

  async getVisible(id: string, viewer?: User) {
    const p = await this.repo.findOne({ where: { id }, relations: { owner: true } });
    const isOwner = !!viewer && p?.ownerId === viewer.id;
    if (!p || (!(p.isActive && p.stock > 0) && !isOwner)) throw new NotFoundException('Produk tidak ditemukan');
    return toProductDto(p);
  }

  // ---------- penjual ----------

  async listOwned(user: User) {
    const items = await this.repo.find({ where: { ownerId: user.id }, relations: { owner: true }, order: { createdAt: 'DESC' } });
    return items.map(toProductDto);
  }

  async create(user: User, dto: CreateProductDto) {
    const store = await this.storeName(user);
    const saved = await this.repo.save(this.repo.create({
      id: newId('p'), ownerId: user.id, seller: store, rating: 0, reviews: 0, isActive: true,
      name: dto.name, category: dto.category, price: dto.price, unit: dto.unit, stock: dto.stock,
      location: dto.location, description: dto.description, imageUrl: dto.imageUrl ?? null,
    }));
    return this.get(saved.id);
  }

  async update(user: User, id: string, dto: UpdateProductDto) {
    const p = await this.owned(user, id);
    Object.assign(p, {
      name: dto.name, category: dto.category, price: dto.price, unit: dto.unit, stock: dto.stock,
      location: dto.location, description: dto.description,
    });
    if (dto.imageUrl !== undefined) p.imageUrl = dto.imageUrl;
    if (dto.isActive !== undefined) p.isActive = dto.isActive;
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
}
