import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPayoutsAndCompletedAt1798260000000 implements MigrationInterface {
    name = 'AddPayoutsAndCompletedAt1798260000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "seller_bank_accounts" (
                "user_id" uuid NOT NULL,
                "bank_name" character varying NOT NULL,
                "account_number" character varying NOT NULL,
                "account_name" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_seller_bank_accounts_user_id" PRIMARY KEY ("user_id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "payouts" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "seller_id" uuid NOT NULL,
                "amount" integer NOT NULL,
                "bank_name" character varying NOT NULL,
                "account_number" character varying NOT NULL,
                "account_name" character varying NOT NULL,
                "reference" character varying,
                "note" text,
                "paid_by" character varying NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_payouts_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "IDX_payouts_seller_created_at"
            ON "payouts" ("seller_id", "created_at")
        `);
        await queryRunner.query(`
            ALTER TABLE "seller_orders"
            ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP WITH TIME ZONE
        `);
        await queryRunner.query(`
            UPDATE "seller_orders"
            SET "completed_at" = "updated_at"
            WHERE "status" = 'selesai' AND "completed_at" IS NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "seller_orders" DROP COLUMN IF EXISTS "completed_at"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_payouts_seller_created_at"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "payouts"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "seller_bank_accounts"`);
    }
}
