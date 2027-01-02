import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { ProductReviewStatus } from '../common/enums';
import { floatTransformer } from '../common/transformers';
import { User } from './user.entity';

@Entity('products')
@Index(['category'])
export class Product {
  @PrimaryColumn() id!: string;
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'owner_id' })
  owner!: User | null;
  @Column({ name: 'owner_id', type: 'uuid', nullable: true }) ownerId!: string | null;
  @Column() name!: string;
  @Column() category!: string;
  @Column('int') price!: number;
  @Column() unit!: string;
  @Column({ type: 'numeric', precision: 3, scale: 2, default: 0, transformer: floatTransformer }) rating!: number;
  /** Jumlah ulasan (di Flutter: `reviews`). */
  @Column('int', { default: 0 }) reviews!: number;
  @Column('int', { default: 0 }) stock!: number;
  /** Nama toko yang tampil (di Flutter: `seller`). */
  @Column() seller!: string;
  @Column() location!: string;
  @Column('text') description!: string;
  @Column({ name: 'image_url', type: 'varchar', nullable: true }) imageUrl!: string | null;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @Column({ name: 'review_status', type: 'varchar', default: ProductReviewStatus.approved }) reviewStatus!: ProductReviewStatus;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
