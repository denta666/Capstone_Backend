import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators';
import { User } from '../entities';
import { CreateOrderDto } from './dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Checkout. Metode online -> status menungguPembayaran (lanjut ke POST /orders/:id/payment). COD -> langsung diproses. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post()
  create(@CurrentUser() u: User, @Body() dto: CreateOrderDto) { return this.orders.create(u, dto); }

  @Get() list(@CurrentUser() u: User) { return this.orders.listMine(u); }
  @Get(':id') one(@CurrentUser() u: User, @Param('id') id: string) { return this.orders.getMine(u, id); }
  @HttpCode(200) @Post(':id/cancel') cancel(@CurrentUser() u: User, @Param('id') id: string) { return this.orders.cancelByBuyer(u, id); }
}
