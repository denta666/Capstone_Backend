import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from './user.entity';

/** Satu baris = satu item checklist yang dicentang. Kunci seperti `guideId:step:item` di Flutter. */
@Entity('learning_progress')
export class LearningProgress {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' }) userId!: string;
  @PrimaryColumn({ name: 'guide_id' }) guideId!: string;
  @PrimaryColumn('int') step!: number;
  @PrimaryColumn('int') item!: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
