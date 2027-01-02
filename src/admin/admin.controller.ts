import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { RequirePermission } from '../common/decorators';
import { Product } from '../entities';
import { AdminService } from './admin.service';
import { ActiveDto, OrdersQuery, PageQuery, ProductReviewDto, ProductsQuery, UsersQuery } from './dto';

/** Tiap endpoint dijaga izin (RBAC) yang dicek di server, bukan hanya disembunyikan di UI. */
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, @InjectDataSource() private readonly ds: DataSource) {}

  @RequirePermission('dashboard.view') @Get('stats') stats() { return this.admin.stats(); }
  @RequirePermission('user.view') @Get('users') users(@Query() q: UsersQuery) { return this.admin.users(q); }
  @RequirePermission('product.view') @Get('products') products(@Query() q: ProductsQuery) { return this.admin.products(q); }
  @RequirePermission('product.edit') @Patch('products/:id/active') active(@Param('id') id: string, @Body() dto: ActiveDto) { return this.admin.setProductActive(id, dto.isActive); }
  @RequirePermission('product.edit') @Patch('products/:id/review') review(@Param('id') id: string, @Body() dto: ProductReviewDto) { return this.admin.reviewProduct(id, dto.decision); }

  /**
   * Hapus permanen satu produk (moderasi). Ulasan produk ikut terhapus; riwayat pesanan
   * tetap utuh karena menyimpan nama dan harga sendiri (product_id jadi NULL).
   */
  @RequirePermission('product.delete') @HttpCode(204) @Delete('products/:id')
  async removeProduct(@Param('id') id: string) {
    const repo = this.ds.getRepository(Product);
    const p = await repo.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    await repo.remove(p);
  }

  @RequirePermission('order.view') @Get('orders') orders(@Query() q: OrdersQuery) { return this.admin.orders(q); }
  @RequirePermission('feedback.view') @Get('feedback') feedback(@Query() q: PageQuery) { return this.admin.feedback(q); }
}