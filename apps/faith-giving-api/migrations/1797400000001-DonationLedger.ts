import { MigrationInterface, QueryRunner } from 'typeorm';

export class DonationLedger1797400000001 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE giving
        ADD COLUMN paid_cents bigint,
        ADD COLUMN covered_fee_cents bigint,
        ADD COLUMN payment_intent_id text;
      CREATE TABLE ledger_export (
        id bigserial PRIMARY KEY,
        user_id uuid NOT NULL,
        exported_at timestamptz NOT NULL DEFAULT now(),
        record_count integer NOT NULL
      )
    `);
  }
  async down(db: QueryRunner) {
    await db.query(`
      DROP TABLE ledger_export;
      ALTER TABLE giving DROP COLUMN paid_cents, DROP COLUMN covered_fee_cents,
        DROP COLUMN payment_intent_id
    `);
  }
}
