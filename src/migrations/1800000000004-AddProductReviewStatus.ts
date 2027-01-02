import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductReviewStatus1800000000004 implements MigrationInterface {
  name = 'AddProductReviewStatus1800000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD COLUMN "review_status" character varying NOT NULL DEFAULT 'approved'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "review_status"`);
  }
}
