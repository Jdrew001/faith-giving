import { config } from 'dotenv';
import { Global, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import { DataSource, QueryRunner } from 'typeorm';
import { AdminAccess1797400000000 } from '../../../migrations/1797400000000-AdminAccess';
import { DonationLedger1797400000001 } from '../../../migrations/1797400000001-DonationLedger';
import { AdminModule } from './admin.module';
import { AdminVerification } from './admin-auth.service';

// Only loopback, synthetic data and a transaction-local search path. No donor database access.
const integration =
  process.env.LEDGER_TEST_POSTGRES === '1' ? describe : describe.skip;
integration('Admin ledger on PostgreSQL', () => {
  const userId = randomUUID();
  const phone = '+18175550111';
  let db: DataSource;
  let runner: QueryRunner;
  let server: INestApplication;
  let base: string;
  const provider = {
    send: jest.fn(),
    check: jest.fn(async (_phone, code) => code === '123456'),
  };
  const auth = new AdminAccess1797400000000();
  const ledger = new DonationLedger1797400000001();
  const sql = (statement: string, values: unknown[] = []) =>
    runner.query(statement, values);

  beforeAll(async () => {
    const env = config().parsed || {};
    db = await new DataSource({
      type: 'postgres',
      host: '127.0.0.1',
      port: 5432,
      database: 'postgres',
      username: process.env.DB_USER || env.DB_USER,
      password: process.env.DB_PASSWORD || env.DB_PASSWORD,
    }).initialize();
    runner = db.createQueryRunner();
    await runner.startTransaction();
    const schema = 'test_ledger_' + randomUUID().replace(/-/g, '');
    await sql(`CREATE SCHEMA ${schema}; SET LOCAL search_path TO ${schema};
      CREATE TABLE "user"(id uuid PRIMARY KEY, phonenumber text);
      CREATE TABLE user_roles_role("userId" uuid,"roleId" int);
      CREATE TABLE individual(id uuid PRIMARY KEY,firstname text,lastname text,email text,phone text);
      CREATE TABLE giving(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamp DEFAULT now(),
        "individualId" uuid,tithe numeric(10,2),"feeCovered" boolean);
      CREATE TABLE offering_type(id integer PRIMARY KEY,label text,is_project boolean);
      CREATE TABLE offering(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"givingId" uuid,amount numeric(10,2),
        type integer,other text,created_at timestamp DEFAULT now());`);
    await sql('INSERT INTO "user" VALUES ($1,$2)', [userId, phone]);
    await sql('INSERT INTO user_roles_role VALUES ($1,0)', [userId]);
    await auth.up(runner);
    await ledger.up(runner);
    await ledger.down(runner);
    await auth.down(runner);
    await auth.up(runner);
    await ledger.up(runner);

    @Global()
    @Module({
      providers: [{ provide: DataSource, useValue: runner }],
      exports: [DataSource],
    })
    class LocalDb {}
    const test = await Test.createTestingModule({
      imports: [LocalDb, AdminModule],
    })
      .overrideProvider(AdminVerification)
      .useValue(provider)
      .compile();
    server = test.createNestApplication();
    server.setGlobalPrefix('api');
    server.use(cookieParser());
    await server.listen(0, '127.0.0.1');
    base = (await server.getUrl()) + '/api/admin/';
  }, 20000);

  afterAll(async () => {
    await server?.close();
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });

  const get = (url: string, cookie = '') =>
    fetch(base + url, { headers: { cookie } });
  const post = (url: string, cookie = '') =>
    fetch(base + 'auth/' + url, {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, code: '123456' }),
    });
  async function login() {
    const res = await post('verifyOtp');
    expect(res.status).toBe(201);
    expect((await res.json()).remainingMs).toBe(28800000);
    const cookie = res.headers.get('set-cookie');
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/i);
    return cookie.split(';')[0];
  }

  it('requires opt-in and Admin role, rechecks revocation, timeout and sign-out', async () => {
    for (const path of ['donations', 'donations/export', 'auth/session']) {
      const denied = await get(path, 'client_data=donor');
      expect(denied.status).toBe(401);
      expect(denied.headers.get('cache-control')).toContain('no-store');
    }
    expect((await post('verifyOtp')).status).toBe(401);
    await sql('UPDATE "user" SET can_access_ledger=true');
    await sql('UPDATE user_roles_role SET "roleId"=1');
    expect((await post('verifyOtp')).status).toBe(401);
    expect(provider.check).not.toHaveBeenCalled();
    await sql('UPDATE user_roles_role SET "roleId"=0');
    await post('requestOtp');
    const cookie = await login();
    expect(provider.send).toHaveBeenCalledWith(phone);
    expect((await get('auth/session', cookie)).status).toBe(200);
    await sql('UPDATE "user" SET can_access_ledger=false');
    expect((await get('donations/export', cookie)).status).toBe(401);
    await sql('UPDATE "user" SET can_access_ledger=true');
    expect((await get('donations', cookie)).status).toBe(401);
    for (const condition of [
      "last_seen=now()-interval '31 minutes'",
      "created_at=now()-interval '8 hours'",
    ]) {
      const expired = await login();
      await sql('UPDATE admin_session SET ' + condition);
      expect((await get('donations', expired)).status).toBe(401);
    }
    const signedOut = await login();
    await post('signOut', signedOut);
    expect((await get('donations', signedOut)).status).toBe(401);
  });

  it('reconciles mixed, project, historical and confirmed gifts across pages and export', async () => {
    await sql(
      'TRUNCATE admin_attempt; UPDATE "user" SET can_access_ledger=true'
    );
    const cookie = await login();
    const page = async (suffix = '') => {
      const res = await get('donations' + suffix, cookie);
      expect(res.status).toBe(200);
      return res.json();
    };
    expect(await page()).toMatchObject({
      count: 0,
      rows: [],
      totals: { tithe: 0, paid: 0, fee: 0, offering: 0 },
    });
    expect((await get('donations/export', cookie)).status).toBe(204);
    await sql(`
      INSERT INTO individual VALUES (gen_random_uuid(),'Alex','Example','alex@example.test','+1 817-555-0123');
      INSERT INTO offering_type VALUES (8,'Mission Project',true),(7,'Other',false);
      INSERT INTO giving ("individualId",tithe,"feeCovered",created_at)
        SELECT id,100,true,'2026-12-15' FROM individual;
      INSERT INTO offering ("givingId",amount,type,other) SELECT id,15,8,NULL FROM giving;
      INSERT INTO offering ("givingId",amount,type,other) SELECT id,10,7,'Food pantry' FROM giving;
      INSERT INTO giving (tithe,"feeCovered",paid_cents,covered_fee_cents,payment_intent_id,created_at)
        VALUES (0,true,2100,100,'private','2026-12-14');
      INSERT INTO offering ("givingId",amount,type) SELECT id,20,8 FROM giving WHERE paid_cents IS NOT NULL;
      INSERT INTO giving(tithe,"feeCovered",created_at)
        SELECT 1,false,'2026-01-01' FROM generate_series(1,5000);
    `);
    const first = await page();
    expect(first.count).toBe(5002);
    expect(first.rows).toHaveLength(50);
    expect(first.totals).toEqual({
      tithe: 510000,
      offering: 4500,
      fee: 405,
      paid: 514905,
    });
    expect(first.rows[0]).toMatchObject({
      tithe: 10000,
      offering: 2500,
      paid: 12805,
      calculated: true,
    });
    expect(first.rows[1]).toMatchObject({
      fee: 100,
      paid: 2100,
      calculated: false,
    });
    expect((await page('?page=101')).rows).toHaveLength(2);
    for (const term of [
      'aLeX eXample',
      'EXAMPLE.test',
      '(817) 555',
      'PANTRY',
    ]) {
      expect((await page('?search=' + encodeURIComponent(term))).count).toBe(1);
    }
    expect((await page('?search=%25')).count).toBe(0);
    expect((await page('?type=offerings')).count).toBe(2);
    const scope = '?search=mission&type=tithing';
    expect((await page(scope)).totals).toEqual({
      tithe: 10000,
      offering: 2500,
      fee: 305,
      paid: 12805,
    });
    const csv = await (await get('donations/export' + scope, cookie)).text();
    expect(csv).toContain('100.00,25.00,3.05,128.05,Online');
    expect(csv).toContain('Food pantry');
    expect(csv).not.toContain('private');
    expect(csv.trim().split('\r\n')).toHaveLength(2);
    const all = await (await get('donations/export', cookie)).text();
    expect(all.trim().split('\r\n')).toHaveLength(5003);
    expect(all).not.toContain('private');
    expect(
      await sql('SELECT user_id,record_count FROM ledger_export ORDER BY id')
    ).toEqual([
      { user_id: userId, record_count: 1 },
      { user_id: userId, record_count: 5002 },
    ]);
    await sql(`INSERT INTO individual VALUES (gen_random_uuid(),'Half','Cent','round@example.test','');
      INSERT INTO giving ("individualId",tithe,"feeCovered") SELECT id,2.50,true FROM individual WHERE firstname='Half'`);
    const half = await page('?search=round');
    expect(half.totals).toEqual({
      tithe: 250,
      offering: 0,
      fee: 35,
      paid: 285,
    });
    expect(half.rows[0].paid).toBe(285);
    expect(
      await (await get('donations/export?search=round', cookie)).text()
    ).toContain('2.50,0.00,0.35,2.85');
  }, 20000);
});
