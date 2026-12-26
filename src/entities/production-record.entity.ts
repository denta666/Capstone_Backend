import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { ProductionStatus, ProductionType } from '../common/enums';
import { floatTransformer } from '../common/transformers';
import { User } from './user.entity';

@Entity('production_records')
export class ProductionRecord {
  @PrimaryColumn() id!: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ type: 'varchar' }) type!: ProductionType;
  @Column({ name: 'start_date', type: 'date' }) startDate!: string;
  @Column() material!: string;
  @Column({ name: 'input_kg', type: 'numeric', precision: 10, scale: 2, transformer: floatTransformer }) inputKg!: number;
  @Column('int') cost!: number;
  @Column('text', { default: '' }) notes!: string;
  @Column({ name: 'photo_url', type: 'varchar', nullable: true }) photoUrl!: string | null;
  @Column({ name: 'yield_kg', type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: floatTransformer }) yieldKg!: number | null;
  @Column({ type: 'varchar' }) status!: ProductionStatus;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
