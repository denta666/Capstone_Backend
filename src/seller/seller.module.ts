import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { ProductsModule } from '../products/products.module';
import { SellerController } from './seller.controller';

@Module({ imports: [ProductsModule, OrdersModule], controllers: [SellerController] })
export class SellerModule {}
