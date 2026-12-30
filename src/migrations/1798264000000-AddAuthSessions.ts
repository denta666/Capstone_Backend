import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAuthSessions1798264000000 implements MigrationInterface {
  name = 'AddAuthSessions1798264000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "auth_sessions" (
      "id" uuid NOT NULL,
      "user_id" uuid NOT NULL,
      "refresh_token_hash" character varying(64) NOT NULL,
      "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
      "revoked_at" TIMESTAMP WITH TIME ZONE,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_auth_sessions_id" PRIMARY KEY ("id"),
      CONSTRAINT "FK_auth_sessions_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
    )`);
    await queryRunner.query(`CREATE INDEX "IDX_auth_sessions_user_expires" ON "auth_sessions" ("user_id", "expires_at")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_auth_sessions_user_expires"`);
    await queryRunner.query(`DROP TABLE "auth_sessions"`);
  }
}
