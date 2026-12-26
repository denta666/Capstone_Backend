import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { FeedbackCategory } from '../common/enums';
import { User } from './user.entity';

@Entity('feedback')
export class Feedback {
  @PrimaryColumn() id!: string;
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user!: User | null;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId!: string | null;
  /** Kosong kalau dikirim tanpa login (tamu). */
  @Column({ default: '' }) email!: string;
  @Column('smallint') rating!: number;
  @Column({ type: 'varchar' }) category!: FeedbackCategory;
  @Column('text') message!: string;
  @Column({ name: 'screenshot_url', type: 'varchar', nullable: true }) screenshotUrl!: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
