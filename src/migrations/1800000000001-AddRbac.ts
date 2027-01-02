import { MigrationInterface, QueryRunner } from 'typeorm';
import { PERMISSIONS, ROLES } from '../rbac/rbac.seed';

export class AddRbac1800000000001 implements MigrationInterface {
  name = 'AddRbac1800000000001';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "permissions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying NOT NULL, "description" text NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_permissions_name" UNIQUE ("name"), CONSTRAINT "PK_permissions" PRIMARY KEY ("id"))`);
    await q.query(`CREATE TABLE "roles" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying NOT NULL, "description" text NOT NULL, "is_system" boolean NOT NULL DEFAULT false, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_roles_name" UNIQUE ("name"), CONSTRAINT "PK_roles" PRIMARY KEY ("id"))`);
    await q.query(`CREATE TABLE "role_permissions" ("role_id" uuid NOT NULL, "permission_id" uuid NOT NULL, CONSTRAINT "PK_role_permissions" PRIMARY KEY ("role_id", "permission_id"))`);
    await q.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_rp_role" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE`);
    await q.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_rp_permission" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE`);

    for (const [name, description] of PERMISSIONS) {
      await q.query(`INSERT INTO "permissions" ("name","description") VALUES ($1,$2)`, [name, description]);
    }
    for (const [name, description, isSystem, perms] of ROLES) {
      await q.query(`INSERT INTO "roles" ("name","description","is_system") VALUES ($1,$2,$3)`, [name, description, isSystem]);
      if (perms.includes('*')) {
        await q.query(`INSERT INTO "role_permissions" SELECT r.id, p.id FROM "roles" r, "permissions" p WHERE r.name=$1`, [name]);
      } else {
        await q.query(
          `INSERT INTO "role_permissions" SELECT r.id, p.id FROM "roles" r JOIN "permissions" p ON p.name = ANY($2::text[]) WHERE r.name=$1`,
          [name, perms],
        );
      }
    }
    // users.role (teks) kini harus berupa nama peran yang ada.
    await q.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_users_role" FOREIGN KEY ("role") REFERENCES "roles"("name") ON UPDATE CASCADE ON DELETE RESTRICT`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_users_role"`);
    await q.query(`DROP TABLE "role_permissions"`);
    await q.query(`DROP TABLE "roles"`);
    await q.query(`DROP TABLE "permissions"`);
  }
}