import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Jejak audit tindakan ubah data oleh admin, disimpan permanen di database. */
@Entity('admin_audit_logs')
@Index(['createdAt'])
@Index(['adminId', 'createdAt'])
export class AdminAuditLog {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'admin_id', type: 'uuid', nullable: true }) adminId!: string | null;
  @Column({ name: 'admin_email' }) adminEmail!: string;
  @Column({ length: 10 }) method!: string;
  @Column() path!: string;
  @Column({ name: 'status_code', type: 'int' }) statusCode!: number;
  @Column({ type: 'jsonb', nullable: true }) body!: Record<string, unknown> | null;
  @Column({ type: 'varchar', nullable: true }) ip!: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
