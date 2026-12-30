import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order, OrderItem, Product, SellerOrder } from '../entities';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { SellerOrdersService } from './seller-orders.service';
import { RefundsModule } from '../payments/refunds.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, SellerOrder, Product]), RefundsModule, NotificationsModule],
  controllers: [OrdersController],
  providers: [OrdersService, SellerOrdersService],
  exports: [OrdersService, SellerOrdersService],
})
export class OrdersModule {}
