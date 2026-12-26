import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { UserRole } from '../common/enums';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) email!: string;
  @Column({ name: 'password_hash' }) passwordHash!: string;
  @Column() name!: string;
  @Column({ default: '' }) phone!: string;
  @Column({ default: '' }) address!: string;
  @Column({ type: 'varchar', default: UserRole.pembeli }) role!: UserRole;
  /** Dinaikkan saat kata sandi diganti, sehingga token lama otomatis tidak berlaku. */
  @Column({ name: 'token_version', default: 0 }) tokenVersion!: number;
  @Column({ name: 'last_guide_id', type: 'varchar', nullable: true }) lastGuideId!: string | null;
  @Column({ name: 'reset_token_hash', type: 'varchar', nullable: true }) resetTokenHash!: string | null;
  @Column({ name: 'reset_token_expires', type: 'timestamptz', nullable: true }) resetTokenExpires!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
