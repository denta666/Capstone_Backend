import { Column, CreateDateColumn, Entity, JoinTable, ManyToMany, PrimaryGeneratedColumn } from 'typeorm';

/** Satu izin = satu tindakan yang boleh/tidak boleh dilakukan, contoh: "product.edit.own". */
@Entity('permissions')
export class Permission {
  @PrimaryGeneratedColumn('uuid') id!: string;
  /** Format: <modul>.<aksi>[.own]. ".own" = hanya data milik sendiri. */
  @Column({ unique: true }) name!: string;
  @Column({ type: 'text' }) description!: string;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

/** Peran = kumpulan izin. users.role menyimpan nama peran ini. */
@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) name!: string;
  @Column({ type: 'text' }) description!: string;
  /** Peran bawaan sistem; jangan dihapus. */
  @Column({ name: 'is_system', default: false }) isSystem!: boolean;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;

  @ManyToMany(() => Permission)
  @JoinTable({
    name: 'role_permissions',
    joinColumn: { name: 'role_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'permission_id', referencedColumnName: 'id' },
  })
  permissions!: Permission[];
}