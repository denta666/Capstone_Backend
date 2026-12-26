import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ApplicationStatus } from '../common/enums';
import { User } from './user.entity';

@Entity('seller_applications')
export class SellerApplication {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE', eager: true })
  @JoinColumn({ name: 'user_id' })
  user!: User;
  @Column({ name: 'user_id', unique: true }) userId!: string;
  @Column({ name: 'store_name' }) storeName!: string;
  @Column('text', { name: 'product_types', array: true }) productTypes!: string[];
  @Column() source!: string;
  @Column() city!: string;
  @Column() address!: string;
  @Column() phone!: string;
  @Column('text') description!: string;
  @Column({ type: 'varchar', default: ApplicationStatus.menunggu }) status!: ApplicationStatus;
  @Column({ name: 'rejection_note', type: 'text', nullable: true }) rejectionNote!: string | null;
  @CreateDateColumn({ name: 'submitted_at', type: 'timestamptz' }) submittedAt!: Date;
  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true }) decidedAt!: Date | null;
}
