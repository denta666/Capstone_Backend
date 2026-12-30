import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { RefundService } from './refund.service';

@Module({
  imports: [NotificationsModule],
  providers: [RefundService],
  exports: [RefundService],
})
export class RefundsModule {}
