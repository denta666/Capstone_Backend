import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { buildDbOptions } from './config/database.config';
import { validateEnv } from './config/env';
import { FeedbackModule } from './feedback/feedback';
import { LearningModule } from './learning/learning';
import { MailModule } from './mail/mail.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { ProductionLogModule } from './production-log/production-log';
import { ProductsModule } from './products/products.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ApplicationsModule } from './seller/applications';
import { SellerModule } from './seller/seller.module';
import { UploadsModule } from './uploads/uploads.module';
import { PhotoCheckModule } from './photo-check/photo-check.module';
import { HealthController } from './health.controller';
import { PublicController } from './public.controller';
import { PayoutsModule } from './payouts/payouts.module';
import { NotificationsModule } from './notifications/notifications.module';
import { GuidesModule } from './guides/guides.module';
import { RbacModule } from './rbac/rbac.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    TypeOrmModule.forRootAsync({ inject: [ConfigService], useFactory: () => ({ ...buildDbOptions(process.env), autoLoadEntities: true }) }),
    AuthModule, MailModule, AdminModule, ApplicationsModule, ProductsModule, SellerModule, OrdersModule, PaymentsModule,
    ReviewsModule, ProductionLogModule, FeedbackModule, LearningModule, UploadsModule, PhotoCheckModule, PayoutsModule, NotificationsModule, GuidesModule, RbacModule,
  ],
  controllers: [HealthController, PublicController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
