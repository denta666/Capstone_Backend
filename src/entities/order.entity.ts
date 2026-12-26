import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { OrderStatus, PaymentMethod, SellerOrderStatus } from '../common/enums';
import { Product } from './product.entity';
import { User } from './user.entity';

@Entity('orders')
@Index(['buyerId', 'createdAt'])
export class Order {
  @PrimaryColumn() id!: string;
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'buyer_id' })
  buyer!: User;
  @Column({ name: 'buyer_id', type: 'uuid' }) buyerId!: string;
  @Column({ type: 'varchar' }) status!: OrderStatus;
  @Column('int') subtotal!: number;
  @Column('int') shipping!: number;
  @Column('int') total!: number;
  @Column({ type: 'varchar' }) courier!: string;
  @Column({ type: 'varchar' }) method!: PaymentMethod;
  @Column() recipient!: string;
  @Column() phone!: string;
  @Column({ default: '' }) address!: string;
  @Column({ default: '' }) city!: string;
  @Column({ type: 'text', nullable: true }) note!: string | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true }) paidAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
  @OneToMany(() => OrderItem, (i) => i.order) items!: OrderItem[];
  @OneToMany(() => SellerOrder, (s) => s.order) sellerOrders!: SellerOrder[];
}

/** Bagian pesanan yang dikirim satu penjual. Satu pesanan bisa punya beberapa penjual. */
@Entity('seller_orders')
@Index(['sellerId', 'createdAt'])
export class SellerOrder {
  @PrimaryColumn() id!: string;
  @ManyToOne(() => Order, (o) => o.sellerOrders, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order!: Order;
  @Column({ name: 'order_id' }) orderId!: string;
  /** Null untuk produk contoh tanpa pemilik. */
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'seller_id' })
  seller!: User | null;
  @Column({ name: 'seller_id', type: 'uuid', nullable: true }) sellerId!: string | null;
  @Column({ type: 'varchar' }) status!: SellerOrderStatus;
  /** Seluruh ongkir dibebankan ke bagian pertama; bagian lain 0. */
  @Column('int', { default: 0 }) shipping!: number;
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true }) completedAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
  @OneToMany(() => OrderItem, (i) => i.sellerOrder) items!: OrderItem[];
}

@Entity('order_items')
export class OrderItem {
  @PrimaryColumn('uuid', { generated: 'uuid' }) id!: string;
  @ManyToOne(() => Order, (o) => o.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order!: Order;
  @Index() @Column({ name: 'order_id' }) orderId!: string;
  @ManyToOne(() => SellerOrder, (s) => s.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'seller_order_id' })
  sellerOrder!: SellerOrder;
  @Column({ name: 'seller_order_id' }) sellerOrderId!: string;
  @ManyToOne(() => Product, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'product_id' })
  product!: Product | null;
  @Column({ name: 'product_id', type: 'varchar', nullable: true }) productId!: string | null;
  /** Snapshot nama/satuan/harga saat checkout, supaya riwayat tidak berubah. */
  @Column() name!: string;
  @Column() unit!: string;
  @Column('int') qty!: number;
  @Column('int') price!: number;
}
