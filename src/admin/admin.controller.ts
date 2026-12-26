import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Roles } from '../common/decorators';
import { UserRole } from '../common/enums';
import { Product } from '../entities';
import { AdminService } from './admin.service';
import { ActiveDto, OrdersQuery, PageQuery, ProductsQuery, UsersQuery } from './dto';

/** Semua endpoint di sini hanya untuk peran `admin` (dicek di server, bukan hanya disembunyikan di UI). */
@Roles(UserRole.admin)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, @InjectDataSource() private readonly ds: DataSource) {}

  @Get('stats') stats() { return this.admin.stats(); }
  @Get('users') users(@Query() q: UsersQuery) { return this.admin.users(q); }
  @Get('products') products(@Query() q: ProductsQuery) { return this.admin.products(q); }
  @Patch('products/:id/active') active(@Param('id') id: string, @Body() dto: ActiveDto) { return this.admin.setProductActive(id, dto.isActive); }

  /**
   * Hapus permanen satu produk (moderasi). Ulasan produk ikut terhapus; riwayat pesanan
   * tetap utuh karena menyimpan nama dan harga sendiri (product_id jadi NULL).
   */
  @HttpCode(204) @Delete('products/:id')
  async removeProduct(@Param('id') id: string) {
    const repo = this.ds.getRepository(Product);
    const p = await repo.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    await repo.remove(p);
  }

  @Get('orders') orders(@Query() q: OrdersQuery) { return this.admin.orders(q); }
  @Get('feedback') feedback(@Query() q: PageQuery) { return this.admin.feedback(q); }
  @Get('audit-logs') auditLogs(@Query() q: PageQuery) { return this.admin.auditLogs(q); }
}