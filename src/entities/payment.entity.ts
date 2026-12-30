import { Column, CreateDateColumn, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { PaymentResult } from '../common/enums';
import { Order } from './order.entity';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @OneToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order!: Order;
  @Column({ name: 'order_id', unique: true }) orderId!: string;
  @Column() provider!: string;
  @Column({ name: 'snap_token', type: 'varchar', nullable: true }) snapToken!: string | null;
  @Column({ name: 'redirect_url', type: 'varchar', nullable: true }) redirectUrl!: string | null;
  @Column({ type: 'varchar', default: PaymentResult.pending }) status!: PaymentResult;
  @Column({ name: 'gross_amount', type: 'int' }) grossAmount!: number;
  @Column({ name: 'raw_notification', type: 'jsonb', nullable: true }) rawNotification!: unknown;
  @Column({ name: 'refund_status', type: 'varchar', nullable: true }) refundStatus!: string | null;
  @Column({ name: 'refund_amount', type: 'int', nullable: true }) refundAmount!: number | null;
  @Column({ name: 'refund_raw', type: 'jsonb', nullable: true }) refundRaw!: unknown;
  @Column({ name: 'refunded_at', type: 'timestamptz', nullable: true }) refundedAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
