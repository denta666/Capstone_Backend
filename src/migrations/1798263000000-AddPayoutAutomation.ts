import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPayoutAutomation1798263000000 implements MigrationInterface {
  name = 'AddPayoutAutomation1798263000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payouts" ADD "status" character varying NOT NULL DEFAULT 'manual'`);
    await queryRunner.query(`ALTER TABLE "payouts" ADD "provider" character varying NOT NULL DEFAULT 'manual'`);
    await queryRunner.query(`ALTER TABLE "payouts" ADD "raw" jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payouts" DROP COLUMN "raw"`);
    await queryRunner.query(`ALTER TABLE "payouts" DROP COLUMN "provider"`);
    await queryRunner.query(`ALTER TABLE "payouts" DROP COLUMN "status"`);
  }
}
