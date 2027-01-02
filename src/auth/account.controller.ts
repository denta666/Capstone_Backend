import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { IsString, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { CurrentUser } from '../common/decorators';
import { OrderStatus, SellerOrderStatus, UserRole } from '../common/enums';
import { Feedback, LearningProgress, Order, Product, ProductionRecord, Review, SellerApplication, SellerOrder, User } from '../entities';
import { SellerBankAccount } from '../payouts/payouts.entities';
import { PayoutsService } from '../payouts/payouts.service';

export class DeleteAccountDto {
  @IsString() @MaxLength(72) password!: string;
}

/**
 * Hapus akun (wajib untuk Google Play). Data pribadi dihapus atau dianonimkan.
 * Pesanan yang sudah selesai tetap disimpan tanpa identitas akun sebagai arsip
 * transaksi (pembeli lain/penjual masih membutuhkannya), karena relasi pesanan ke
 * akun dilindungi database.
 */
@Controller('account')
export class AccountController {
  constructor(private readonly ds: DataSource, private readonly payouts: PayoutsService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  @Delete()
  async remove(@CurrentUser() user: User, @Body() dto: DeleteAccountDto) {
    if (user.role !== UserRole.pembeli && user.role !== UserRole.penjual) throw new ForbiddenException('Akun admin/staf tidak bisa dihapus dari aplikasi');
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) throw new BadRequestException('Kata sandi salah');

    const running = [OrderStatus.menungguPembayaran, OrderStatus.diproses, OrderStatus.dikirim];
    const sellerRunning = [SellerOrderStatus.baru, SellerOrderStatus.diproses, SellerOrderStatus.dikirim];

    await this.ds.transaction(async (m) => {
      const buyerBusy = await m.createQueryBuilder(Order, 'o')
        .where('o.buyer_id = :id AND o.status IN (:...s)', { id: user.id, s: running }).getCount();
      const sellerBusy = await m.createQueryBuilder(SellerOrder, 's')
        .where('s.seller_id = :id AND s.status IN (:...s2)', { id: user.id, s2: sellerRunning }).getCount();
      if (buyerBusy || sellerBusy) {
        throw new ConflictException('Masih ada pesanan yang berjalan. Selesaikan atau batalkan dulu sebelum menghapus akun.');
      }

      // Saldo penjual yang belum ditransfer tidak boleh hilang bersama akun.
      const balance = await this.payouts.balanceOf(user.id, m);
      if (balance.outstanding > 0) {
        throw new ConflictException(
          `Masih ada saldo Rp ${balance.outstanding.toLocaleString('id-ID')} yang belum dicairkan. Cairkan dulu sebelum menghapus akun.`,
        );
      }

      await m.delete(SellerBankAccount, { userId: user.id });
      await m.delete(ProductionRecord, { userId: user.id });
      await m.delete(LearningProgress, { userId: user.id });
      await m.delete(SellerApplication, { userId: user.id });
      await m.delete(Product, { ownerId: user.id }); // ulasan produk ikut terhapus (cascade)
      await m.update(Feedback, { userId: user.id }, { userId: null, email: '' });
      await m.update(Review, { authorId: user.id }, { authorName: 'Pengguna' });

      await m.update(User, { id: user.id }, {
        email: `dihapus-${user.id}@akun-dihapus.invalid`,
        name: 'Akun dihapus',
        phone: '',
        address: '',
        role: UserRole.pembeli,
        passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10),
        tokenVersion: user.tokenVersion + 1, // semua token lama jadi tidak berlaku
        lastGuideId: null,
        resetTokenHash: null,
        resetTokenExpires: null,
      });
    });
  }
}