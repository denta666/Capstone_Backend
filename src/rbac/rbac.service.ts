import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class RbacService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Semua izin beserta peran yang memilikinya. */
  async permissions() {
    return this.ds.query(
      `SELECT p.id, p.name, p.description, p.is_active AS "isActive",
              COALESCE(array_agg(r.name ORDER BY r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
         FROM permissions p
         LEFT JOIN role_permissions rp ON rp.permission_id = p.id
         LEFT JOIN roles r ON r.id = rp.role_id
        GROUP BY p.id ORDER BY p.name`,
    );
  }

  /** Semua peran beserta daftar izin dan jumlah penggunanya. */
  async roles() {
    return this.ds.query(
      `SELECT r.id, r.name, r.description, r.is_system AS "isSystem", r.is_active AS "isActive",
              (SELECT count(*)::int FROM users u WHERE u.role = r.name) AS "userCount",
              COALESCE((SELECT array_agg(p.name ORDER BY p.name) FROM role_permissions rp
                         JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = r.id), '{}') AS permissions
         FROM roles r ORDER BY r.is_system DESC, r.name`,
    );
  }

  private cache = new Map<string, { at: number; perms: string[] }>();
  private static readonly TTL_MS = 30_000;

  /** Izin aktif milik satu peran. Peran `admin` selalu memegang semua izin aktif. Di-cache 30 detik. */
  async permissionsOf(roleName: string): Promise<string[]> {
    const hit = this.cache.get(roleName);
    if (hit && Date.now() - hit.at < RbacService.TTL_MS) return hit.perms;
    const rows: { name: string }[] =
      roleName === 'admin'
        ? await this.ds.query(`SELECT name FROM permissions WHERE is_active`)
        : await this.ds.query(
            `SELECT p.name FROM roles r JOIN role_permissions rp ON rp.role_id = r.id
               JOIN permissions p ON p.id = rp.permission_id
              WHERE r.name = $1 AND r.is_active AND p.is_active`,
            [roleName],
          );
    const perms = rows.map((x) => x.name);
    this.cache.set(roleName, { at: Date.now(), perms });
    return perms;
  }

  /** Ganti seluruh izin satu peran. Peran `admin` terkunci supaya tidak ada yang mengunci dirinya sendiri. */
  async setRolePermissions(roleId: string, names: string[]) {
    const role = (await this.ds.query(`SELECT id, name FROM roles WHERE id = $1`, [roleId]))[0];
    if (!role) throw new NotFoundException('Peran tidak ditemukan');
    if (role.name === 'admin') throw new ForbiddenException('Izin peran admin tidak bisa diubah');
    const uniq = [...new Set(names)];
    const found = await this.ds.query(`SELECT id, name FROM permissions WHERE name = ANY($1::text[])`, [uniq]);
    if (found.length !== uniq.length) throw new BadRequestException('Ada nama izin yang tidak dikenal');
    await this.ds.transaction(async (m) => {
      await m.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);
      for (const p of found) await m.query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2)`, [roleId, p.id]);
    });
    this.cache.clear();
    return { ok: true, count: found.length };
  }

  /**
   * Ubah peran seorang pengguna (khusus pengelola). Aturan:
   * tidak boleh mengubah diri sendiri; `penjual` hanya lewat persetujuan pengajuan;
   * penjual tidak bisa diturunkan dari sini (punya produk & saldo).
   */
  async setUserRole(actorId: string, userId: string, roleName: string) {
    if (actorId === userId) throw new ForbiddenException('Tidak bisa mengubah peran akunmu sendiri');
    if (roleName === 'penjual') throw new BadRequestException('Peran penjual diberikan lewat persetujuan pengajuan penjual');
    const role = (await this.ds.query(`SELECT name FROM roles WHERE name = $1 AND is_active`, [roleName]))[0];
    if (!role) throw new BadRequestException('Peran tidak dikenal');
    const user = (await this.ds.query(`SELECT id, role FROM users WHERE id = $1`, [userId]))[0];
    if (!user) throw new NotFoundException('Pengguna tidak ditemukan');
    if (user.role === 'penjual') throw new ConflictException('Akun penjual tidak bisa diubah perannya dari sini');
    if (user.role === roleName) return { ok: true };
    // tokenVersion naik: sesi lama berakhir, peran baru berlaku di login berikutnya.
    await this.ds.query(`UPDATE users SET role = $2, token_version = token_version + 1 WHERE id = $1`, [userId, roleName]);
    return { ok: true };
  }
}