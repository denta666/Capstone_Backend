import { Column, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

/** Rekening bank tujuan pencairan. Satu rekening per penjual. */
@Entity('seller_bank_accounts')
export class SellerBankAccount {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ name: 'bank_name' }) bankName!: string;
  @Column({ name: 'account_number' }) accountNumber!: string;
  @Column({ name: 'account_name' }) accountName!: string;
  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' }) updatedAt!: Date;
}

/** Catatan transfer dari platform ke penjual (dibuat admin setelah transfer manual). */
@Entity('payouts')
@Index(['sellerId', 'createdAt'])
@Index('UQ_payouts_idempotency_key', ['idempotencyKey'], {
  unique: true,
  where: '"idempotency_key" IS NOT NULL',
})
export class Payout {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'seller_id', type: 'uuid' }) sellerId!: string;
  @Column('int') amount!: number;
  /** Salinan rekening saat transfer, supaya riwayat tidak berubah kalau rekening diganti. */
  @Column({ name: 'bank_name' }) bankName!: string;
  @Column({ name: 'account_number' }) accountNumber!: string;
  @Column({ name: 'account_name' }) accountName!: string;
  @Column({ type: 'varchar', nullable: true }) reference!: string | null;
  @Column({ name: 'idempotency_key', type: 'uuid', nullable: true }) idempotencyKey!: string | null;
  @Column({ type: 'text', nullable: true }) note!: string | null;
  @Column({ name: 'paid_by' }) paidBy!: string;
  @Column({ type: 'varchar', default: 'manual' }) status!: string;
  @Column({ type: 'varchar', default: 'manual' }) provider!: string;
  @Column({ type: 'jsonb', nullable: true }) raw!: unknown;
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' }) createdAt!: Date;
}