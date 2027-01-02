import { MigrationInterface, QueryRunner } from 'typeorm';

/** Izin kini benar-benar dicek di endpoint admin, jadi catatan "belum bisa dipakai" dihapus. */
export class RbacRoleNotes1800000000002 implements MigrationInterface {
  name = 'RbacRoleNotes1800000000002';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE "roles" SET "description" = replace("description", ' Belum bisa dipakai sebelum izin diterapkan di endpoint.', '')`);
  }

  public async down(): Promise<void> {
    // tidak ada yang perlu dikembalikan
  }
}