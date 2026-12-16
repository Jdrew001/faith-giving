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
    for (const path of [
      'donations',
      'donations/export',
      'auth/session',
      'donors',
      'donors/' + randomUUID(),
      'donors/invalid',
    ]) {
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
    expect((await get('donors', cookie)).status).toBe(401);
    expect((await get('donors/' + randomUUID(), cookie)).status).toBe(401);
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

  it('reconciles the directory prototype, matches lifetime activity and isolates profiles', async () => {
    await sql(
      'TRUNCATE admin_attempt, individual, giving, offering, offering_type; UPDATE "user" SET can_access_ledger=true'
    );
    const cookie = await login();
    async function read(path = '') {
      const response = await get('donors' + path, cookie);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toContain('no-store');
      return response.json();
    }
    const zero = { tithe: 0, offering: 0, paid: 0, fee: 0 };
    expect(await read()).toMatchObject({ count: 0, rows: [], totals: zero });
    const people = ['Marcus', 'Elena', 'David', 'Hannah', 'Caleb'].map(() =>
      randomUUID()
    );
    const [marcus, elena, david, hannah, caleb] = people;
    await sql(
      `
      INSERT INTO individual VALUES
        ($1,'Marcus','Vance','marcus@example.test','+1 817-555-0142'),
        ($2,'Elena','Rostova',NULL,NULL), ($3,'David','Jenkins','',''),
        ($4,'Hannah','Okafor','',''), ($5,'Caleb','Morales','','');
      `,
      people
    );
    await sql(
      `INSERT INTO offering_type VALUES (1,'Building Fund',false),(2,'Global Missions',true),(3,'Other',false)`
    );
    async function gift(
      id: string,
      date: string,
      tithe: number,
      fee: number | null,
      funds: number[] = []
    ) {
      const total = tithe + funds.reduce((a, b) => a + b, 0);
      const [row] = await sql(
        `INSERT INTO giving ("individualId",created_at,tithe,"feeCovered",paid_cents,covered_fee_cents,payment_intent_id)
        VALUES ($1,$2,$3,$4,$5,$6,'private') RETURNING id`,
        [
          id,
          date,
          tithe,
          fee !== 0,
          fee === null ? null : Math.round(total * 100) + fee,
          fee,
        ]
      );
      for (const [index, amount] of funds.entries())
        if (amount)
          await sql(
            'INSERT INTO offering ("givingId",amount,type,other) VALUES ($1,$2,$3,$4)',
            [row.id, amount, index + 1, index === 2 ? 'Pantry' : null]
          );
    }
    await gift(marcus, '2026-12-15', 450, 1350, [150]);
    await gift(marcus, '2026-12-08', 450, 1020);
    await gift(marcus, '2026-11-17', 450, 1460, [0, 200]);
    await gift(elena, '2026-12-14', 320, 734);
    await gift(elena, '2026-12-10', 320, 954, [0, 0, 100]);
    await gift(david, '2026-12-14', 800, 2340, [0, 100, 150]);
    await gift(david, '2026-12-03', 800, 1790);
    await gift(david, '2026-11-30', 800, 2450, [0, 0, 300]);
    await gift(hannah, '2026-12-13', 200, 745, [0, 0, 125]);
    await gift(hannah, '2026-11-30', 200, 0);
    await gift(caleb, '2026-12-12', 0, 0, [0, 0, 175]);
    const ledger = await (await get('donations', cookie)).json();
    await gift(null, '2026-12-20', 999, 0);
    const all = await read();
    expect(all).toMatchObject({
      count: 5,
      giftCount: 11,
      totals: { tithe: 479000, offering: 130000, fee: 12843, paid: 621843 },
    });
    expect(ledger).toMatchObject({ count: all.giftCount, totals: all.totals });
    for (const donor of all.rows) {
      const detail = await read('/' + donor.id);
      expect(detail).toMatchObject(donor);
      const gifts = ledger.rows.filter((row) => row.donor === donor.donor);
      expect(gifts).toHaveLength(detail.giftCount);
      for (const key of ['tithe', 'offering', 'paid', 'fee']) {
        expect(detail.totals[key]).toBe(
          gifts.reduce((sum, gift) => sum + gift[key], 0)
        );
      }
    }
    expect(all.rows.map((r) => r.status)).toEqual([
      ...Array(4).fill('Recurring Tither'),
      'First-Time Donor',
    ]);
    expect(all.rows[0].id).toBe(marcus);
    expect(JSON.stringify(all)).not.toMatch(
      /private|historical|Pantry|titheCount/
    );
    for (const term of [
      'maRCus VANce',
      '@example.test',
      '(817) 555',
      'BUILDING fund',
    ]) {
      const page = await read('?search=' + encodeURIComponent(term));
      expect(page).toMatchObject({
        count: 1,
        giftCount: 3,
        totals: all.rows[0].totals,
        rows: [all.rows[0]],
      });
    }
    expect((await read('?search=pantry')).count).toBe(4);
    expect((await read('?search=missions')).count).toBe(2);
    expect(await read('?search=%25')).toMatchObject({ count: 0, totals: zero });
    const profile = await read('/' + marcus);
    expect(profile).toMatchObject({
      ...all.rows[0],
      firstGift: '2026-11-17',
      lastGift: '2026-12-15',
      topFund: 'Global Missions',
      averageGift: 57943,
      coveredPercent: 100,
      tithePercent: 79,
      offeringPercent: 21,
      totals: { paid: 173830, tithe: 135000, offering: 35000, fee: 3830 },
    });
    expect(await read('/' + caleb)).toMatchObject({
      tithePercent: 0,
      offeringPercent: 100,
      coveredPercent: 0,
    });
    const duplicate = randomUUID();
    await sql("INSERT INTO individual VALUES ($1,'Marcus','Vance',NULL,NULL)", [
      duplicate,
    ]);
    expect((await get('donors/' + duplicate, cookie)).status).toBe(404);
    await gift(duplicate, '2026-10-01', 2.5, null);
    await gift(duplicate, '2026-10-02', 0, 0, [0, 0, 15]);
    expect((await read('?search=marcus')).count).toBe(2);
    expect(await read('/' + duplicate)).toMatchObject({
      email: '',
      phone: '',
      calculatedCount: 1,
      status: 'Repeat Donor',
      totals: { paid: 1785, fee: 35 },
    });
    expect(await read('/' + marcus)).toEqual(profile);
    const zeroDonor = randomUUID();
    await sql("INSERT INTO individual VALUES ($1,'Zero','Amount',NULL,NULL)", [
      zeroDonor,
    ]);
    await gift(zeroDonor, '2026-10-03', 0, 0);
    expect(await read('/' + zeroDonor)).toMatchObject({
      tithePercent: 0,
      offeringPercent: 0,
      topFund: null,
    });
    await sql('DELETE FROM individual WHERE id=$1', [marcus]);
    for (const key of [marcus, 'invalid', randomUUID()])
      expect((await get('donors/' + key, cookie)).status).toBe(404);
    for (const query of [
      'page=0',
      'search=a&search=b',
      'search=' + 'a'.repeat(161),
    ])
      expect((await get('donors?' + query, cookie)).status).toBe(400);
    await sql(`WITH people AS (INSERT INTO individual SELECT gen_random_uuid(),'Batch','Donor',NULL,NULL FROM generate_series(1,101) RETURNING id)
      INSERT INTO giving ("individualId",tithe,"feeCovered") SELECT id,1,false FROM people CROSS JOIN generate_series(1,50)`);
    const pages = [];
    for (const n of [1, 2, 3])
      pages.push(await read('?search=batch&page=' + n));
    expect(pages.map((p) => p.rows.length)).toEqual([50, 50, 1]);
    expect(new Set(pages.flatMap((p) => p.rows.map((r) => r.id))).size).toBe(
      101
    );
    expect(pages[2]).toMatchObject({
      count: 101,
      giftCount: 5050,
      calculatedCount: 5050,
      totals: { paid: 505000 },
    });
  }, 20000);
});
