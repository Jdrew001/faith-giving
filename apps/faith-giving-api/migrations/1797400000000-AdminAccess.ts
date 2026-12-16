import { MigrationInterface, QueryRunner } from 'typeorm';

export class AdminAccess1797400000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE "user" ADD COLUMN can_access_ledger boolean NOT NULL DEFAULT false;
      CREATE TABLE admin_session (
        token_hash text PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        phone_hash text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_seen timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE admin_attempt (
        key text PRIMARY KEY,
        attempts integer NOT NULL,
        expires_at timestamptz NOT NULL
      )
    `);
  }

  async down(db: QueryRunner) {
    await db.query(`
      DROP TABLE admin_attempt, admin_session;
      ALTER TABLE "user" DROP COLUMN can_access_ledger
    `);
  }
}
