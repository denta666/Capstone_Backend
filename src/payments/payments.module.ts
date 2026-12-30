import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order, Payment } from '../entities';
import { OrdersModule } from '../orders/orders.module';
import { MidtransPaymentGateway } from './midtrans-payment.gateway';
import { MockPaymentGateway } from './mock-payment.gateway';
import { PaymentGateway } from './payment-gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RefundsModule } from './refunds.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([Order, Payment]), OrdersModule, RefundsModule, NotificationsModule],
  controllers: [PaymentsController],
  providers: [
    MockPaymentGateway,
    MidtransPaymentGateway,
    {
      provide: PaymentGateway,
      inject: [ConfigService, MockPaymentGateway, MidtransPaymentGateway],
      useFactory: (c: ConfigService, mock: MockPaymentGateway, mid: MidtransPaymentGateway) =>
        (c.get('PAYMENT_PROVIDER') ?? 'mock') === 'midtrans' ? mid : mock,
    },
    PaymentsService,
  ],
})
export class PaymentsModule {}
