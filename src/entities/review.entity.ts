import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Product } from './product.entity';
import { User } from './user.entity';

@Entity('reviews')
@Index(['authorId', 'orderId', 'productId'], { unique: true })
export class Review {
  @PrimaryColumn() id!: string;
  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product!: Product;
  @Index() @Column({ name: 'product_id' }) productId!: string;
  @Column({ name: 'order_id', type: 'varchar', nullable: true }) orderId!: string | null;
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'author_id' })
  author!: User | null;
  @Column({ name: 'author_id', type: 'uuid', nullable: true }) authorId!: string | null;
  @Column({ name: 'author_name' }) authorName!: string;
  @Column('smallint') rating!: number;
  @Column('text') comment!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
