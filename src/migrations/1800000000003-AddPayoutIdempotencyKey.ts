import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPayoutIdempotencyKey1800000000003 implements MigrationInterface {
  name = 'AddPayoutIdempotencyKey1800000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payouts" ADD "idempotency_key" uuid`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payouts_idempotency_key" ON "payouts" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_payouts_idempotency_key"`);
    await queryRunner.query(`ALTER TABLE "payouts" DROP COLUMN "idempotency_key"`);
  }
}
