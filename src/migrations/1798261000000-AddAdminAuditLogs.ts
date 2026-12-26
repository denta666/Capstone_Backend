import { MigrationInterface, QueryRunner } from "typeorm";

export class AddAdminAuditLogs1798261000000 implements MigrationInterface {
    name = 'AddAdminAuditLogs1798261000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "admin_id" uuid,
                "admin_email" character varying NOT NULL,
                "method" character varying(10) NOT NULL,
                "path" character varying NOT NULL,
                "status_code" integer NOT NULL,
                "body" jsonb,
                "ip" character varying,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_admin_audit_logs_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "IDX_admin_audit_logs_created_at"
            ON "admin_audit_logs" ("created_at")
        `);
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "IDX_admin_audit_logs_admin_created_at"
            ON "admin_audit_logs" ("admin_id", "created_at")
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_admin_audit_logs_admin_created_at"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_admin_audit_logs_created_at"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "admin_audit_logs"`);
    }
}
