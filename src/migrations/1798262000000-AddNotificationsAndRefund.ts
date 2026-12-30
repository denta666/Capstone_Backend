import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNotificationsAndRefund1798262000000 implements MigrationInterface {
  name = 'AddNotificationsAndRefund1798262000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" ADD "refund_status" character varying`);
    await queryRunner.query(`ALTER TABLE "payments" ADD "refund_amount" integer`);
    await queryRunner.query(`ALTER TABLE "payments" ADD "refund_raw" jsonb`);
    await queryRunner.query(`ALTER TABLE "payments" ADD "refunded_at" TIMESTAMP WITH TIME ZONE`);

    await queryRunner.query(`CREATE TABLE "notifications" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid(),
      "user_id" uuid NOT NULL,
      "type" character varying(40) NOT NULL,
      "title" character varying(160) NOT NULL,
      "body" text NOT NULL,
      "link" character varying,
      "is_read" boolean NOT NULL DEFAULT false,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_notifications" PRIMARY KEY ("id")
    )`);
    await queryRunner.query(`CREATE INDEX "IDX_notifications_user_created_at" ON "notifications" ("user_id", "created_at")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_notifications_user_created_at"`);
    await queryRunner.query(`DROP TABLE "notifications"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "refunded_at"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "refund_raw"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "refund_amount"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "refund_status"`);
  }
}
