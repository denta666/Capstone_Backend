import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { UserRole } from '../common/enums';
import { User } from '../entities';
import { ReportQuery, SellerStatusDto } from '../orders/dto';
import { SellerOrdersService } from '../orders/seller-orders.service';
import { ActiveDto, CreateProductDto, StockDto, UpdateProductDto } from '../products/dto';
import { ProductsService } from '../products/products.service';

/** Semua endpoint di sini hanya untuk akun berperan `penjual`. */
@Roles(UserRole.penjual)
@Controller('seller')
export class SellerController {
  constructor(private readonly products: ProductsService, private readonly orders: SellerOrdersService) {}

  @Get('products') listProducts(@CurrentUser() u: User) { return this.products.listOwned(u); }
  @Post('products') createProduct(@CurrentUser() u: User, @Body() dto: CreateProductDto) { return this.products.create(u, dto); }
  @Patch('products/:id') updateProduct(@CurrentUser() u: User, @Param('id') id: string, @Body() dto: UpdateProductDto) { return this.products.update(u, id, dto); }
  @Patch('products/:id/stock') stock(@CurrentUser() u: User, @Param('id') id: string, @Body() dto: StockDto) { return this.products.setStock(u, id, dto.stock); }
  @Patch('products/:id/active') active(@CurrentUser() u: User, @Param('id') id: string, @Body() dto: ActiveDto) { return this.products.setActive(u, id, dto.isActive); }
  @HttpCode(204) @Delete('products/:id') async remove(@CurrentUser() u: User, @Param('id') id: string) { await this.products.remove(u, id); }

  @Get('orders') listOrders(@CurrentUser() u: User) { return this.orders.list(u); }
  @Get('orders/:id') order(@CurrentUser() u: User, @Param('id') id: string) { return this.orders.get(u, id); }
  @Patch('orders/:id/status') status(@CurrentUser() u: User, @Param('id') id: string, @Body() dto: SellerStatusDto) { return this.orders.updateStatus(u, id, dto.status); }

  @Get('report') report(@CurrentUser() u: User, @Query() q: ReportQuery) { return this.orders.report(u, q.days ?? 7); }
}
