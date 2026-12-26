import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1794376527885 implements MigrationInterface {
    name = 'InitialSchema1794376527885'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "email" character varying NOT NULL, "password_hash" character varying NOT NULL, "name" character varying NOT NULL, "phone" character varying NOT NULL DEFAULT '', "address" character varying NOT NULL DEFAULT '', "role" character varying NOT NULL DEFAULT 'pembeli', "token_version" integer NOT NULL DEFAULT '0', "last_guide_id" character varying, "reset_token_hash" character varying, "reset_token_expires" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "seller_applications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "store_name" character varying NOT NULL, "product_types" text array NOT NULL, "source" character varying NOT NULL, "city" character varying NOT NULL, "address" character varying NOT NULL, "phone" character varying NOT NULL, "description" text NOT NULL, "status" character varying NOT NULL DEFAULT 'menunggu', "rejection_note" text, "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "decided_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_b25f3c1be9f3510bd45fcf688b9" UNIQUE ("user_id"), CONSTRAINT "PK_203be9b9b1f8ff560e8af1f90a5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "products" ("id" character varying NOT NULL, "owner_id" uuid, "name" character varying NOT NULL, "category" character varying NOT NULL, "price" integer NOT NULL, "unit" character varying NOT NULL, "rating" numeric(3,2) NOT NULL DEFAULT '0', "reviews" integer NOT NULL DEFAULT '0', "stock" integer NOT NULL DEFAULT '0', "seller" character varying NOT NULL, "location" character varying NOT NULL, "description" text NOT NULL, "image_url" character varying, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_c3932231d2385ac248d0888d95" ON "products" ("category") `);
        await queryRunner.query(`CREATE TABLE "orders" ("id" character varying NOT NULL, "buyer_id" uuid NOT NULL, "status" character varying NOT NULL, "subtotal" integer NOT NULL, "shipping" integer NOT NULL, "total" integer NOT NULL, "courier" character varying NOT NULL, "method" character varying NOT NULL, "recipient" character varying NOT NULL, "phone" character varying NOT NULL, "address" character varying NOT NULL DEFAULT '', "city" character varying NOT NULL DEFAULT '', "note" text, "expires_at" TIMESTAMP WITH TIME ZONE, "paid_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_d1b208d267ac978ed7ff5f4fce" ON "orders" ("buyer_id", "created_at") `);
        await queryRunner.query(`CREATE TABLE "seller_orders" ("id" character varying NOT NULL, "order_id" character varying NOT NULL, "seller_id" uuid, "status" character varying NOT NULL, "shipping" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ad51e1ce24eed4fbd4f48d94985" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_ff94adfc84bfbb8eaa1c5df100" ON "seller_orders" ("seller_id", "created_at") `);
        await queryRunner.query(`CREATE TABLE "order_items" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "order_id" character varying NOT NULL, "seller_order_id" character varying NOT NULL, "product_id" character varying, "name" character varying NOT NULL, "unit" character varying NOT NULL, "qty" integer NOT NULL, "price" integer NOT NULL, CONSTRAINT "PK_005269d8574e6fac0493715c308" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_145532db85752b29c57d2b7b1f" ON "order_items" ("order_id") `);
        await queryRunner.query(`CREATE TABLE "payments" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "order_id" character varying NOT NULL, "provider" character varying NOT NULL, "snap_token" character varying, "redirect_url" character varying, "status" character varying NOT NULL DEFAULT 'pending', "gross_amount" integer NOT NULL, "raw_notification" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_b2f7b823a21562eeca20e72b006" UNIQUE ("order_id"), CONSTRAINT "REL_b2f7b823a21562eeca20e72b00" UNIQUE ("order_id"), CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "reviews" ("id" character varying NOT NULL, "product_id" character varying NOT NULL, "order_id" character varying, "author_id" uuid, "author_name" character varying NOT NULL, "rating" smallint NOT NULL, "comment" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_231ae565c273ee700b283f15c1d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_9482e9567d8dcc2bc615981ef4" ON "reviews" ("product_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_c7837dd23a8add4daf90600185" ON "reviews" ("author_id", "order_id", "product_id") `);
        await queryRunner.query(`CREATE TABLE "production_records" ("id" character varying NOT NULL, "user_id" uuid NOT NULL, "type" character varying NOT NULL, "start_date" date NOT NULL, "material" character varying NOT NULL, "input_kg" numeric(10,2) NOT NULL, "cost" integer NOT NULL, "notes" text NOT NULL DEFAULT '', "photo_url" character varying, "yield_kg" numeric(10,2), "status" character varying NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_38d4f7e2c6b6ca67d35dd934cee" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_a5b051fb5a53f061687fc16207" ON "production_records" ("user_id") `);
        await queryRunner.query(`CREATE TABLE "feedback" ("id" character varying NOT NULL, "user_id" uuid, "email" character varying NOT NULL DEFAULT '', "rating" smallint NOT NULL, "category" character varying NOT NULL, "message" text NOT NULL, "screenshot_url" character varying, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8389f9e087a57689cd5be8b2b13" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "learning_progress" ("user_id" uuid NOT NULL, "guide_id" character varying NOT NULL, "step" integer NOT NULL, "item" integer NOT NULL, CONSTRAINT "PK_46b766d856c5de03250ee6aa35e" PRIMARY KEY ("user_id", "guide_id", "step", "item"))`);
        await queryRunner.query(`ALTER TABLE "seller_applications" ADD CONSTRAINT "FK_b25f3c1be9f3510bd45fcf688b9" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "products" ADD CONSTRAINT "FK_47f06db8065c55a363b6db3ae82" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "FK_5e90e93d0e036c3fadbaefa4d0a" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "seller_orders" ADD CONSTRAINT "FK_7bfca8b1e7e215b3f79d25b0ec1" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "seller_orders" ADD CONSTRAINT "FK_0a3e2e7598abc10e915fc3c63b2" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD CONSTRAINT "FK_145532db85752b29c57d2b7b1f1" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD CONSTRAINT "FK_4a735d25c4d3a614ffe681aeb61" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD CONSTRAINT "FK_9263386c35b6b242540f9493b00" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payments" ADD CONSTRAINT "FK_b2f7b823a21562eeca20e72b006" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "reviews" ADD CONSTRAINT "FK_9482e9567d8dcc2bc615981ef44" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "reviews" ADD CONSTRAINT "FK_7efc8ac1a6389e4e9317435ad2b" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "production_records" ADD CONSTRAINT "FK_a5b051fb5a53f061687fc162076" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "feedback" ADD CONSTRAINT "FK_121c67d42dd543cca0809f59901" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "learning_progress" ADD CONSTRAINT "FK_f85487335c601f4077cf99c2540" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "learning_progress" DROP CONSTRAINT "FK_f85487335c601f4077cf99c2540"`);
        await queryRunner.query(`ALTER TABLE "feedback" DROP CONSTRAINT "FK_121c67d42dd543cca0809f59901"`);
        await queryRunner.query(`ALTER TABLE "production_records" DROP CONSTRAINT "FK_a5b051fb5a53f061687fc162076"`);
        await queryRunner.query(`ALTER TABLE "reviews" DROP CONSTRAINT "FK_7efc8ac1a6389e4e9317435ad2b"`);
        await queryRunner.query(`ALTER TABLE "reviews" DROP CONSTRAINT "FK_9482e9567d8dcc2bc615981ef44"`);
        await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_b2f7b823a21562eeca20e72b006"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP CONSTRAINT "FK_9263386c35b6b242540f9493b00"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP CONSTRAINT "FK_4a735d25c4d3a614ffe681aeb61"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP CONSTRAINT "FK_145532db85752b29c57d2b7b1f1"`);
        await queryRunner.query(`ALTER TABLE "seller_orders" DROP CONSTRAINT "FK_0a3e2e7598abc10e915fc3c63b2"`);
        await queryRunner.query(`ALTER TABLE "seller_orders" DROP CONSTRAINT "FK_7bfca8b1e7e215b3f79d25b0ec1"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "FK_5e90e93d0e036c3fadbaefa4d0a"`);
        await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "FK_47f06db8065c55a363b6db3ae82"`);
        await queryRunner.query(`ALTER TABLE "seller_applications" DROP CONSTRAINT "FK_b25f3c1be9f3510bd45fcf688b9"`);
        await queryRunner.query(`DROP TABLE "learning_progress"`);
        await queryRunner.query(`DROP TABLE "feedback"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a5b051fb5a53f061687fc16207"`);
        await queryRunner.query(`DROP TABLE "production_records"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c7837dd23a8add4daf90600185"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9482e9567d8dcc2bc615981ef4"`);
        await queryRunner.query(`DROP TABLE "reviews"`);
        await queryRunner.query(`DROP TABLE "payments"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_145532db85752b29c57d2b7b1f"`);
        await queryRunner.query(`DROP TABLE "order_items"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ff94adfc84bfbb8eaa1c5df100"`);
        await queryRunner.query(`DROP TABLE "seller_orders"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d1b208d267ac978ed7ff5f4fce"`);
        await queryRunner.query(`DROP TABLE "orders"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c3932231d2385ac248d0888d95"`);
        await queryRunner.query(`DROP TABLE "products"`);
        await queryRunner.query(`DROP TABLE "seller_applications"`);
        await queryRunner.query(`DROP TABLE "users"`);
    }

}
