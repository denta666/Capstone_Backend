import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminPayoutsController, SellerPayoutsController } from './payouts.controller';
import { Payout, SellerBankAccount } from './payouts.entities';
import { PayoutsService } from './payouts.service';

@Module({
  imports: [TypeOrmModule.forFeature([SellerBankAccount, Payout])],
  controllers: [SellerPayoutsController, AdminPayoutsController],
  providers: [PayoutsService],
  exports: [PayoutsService],
})
export class PayoutsModule {}