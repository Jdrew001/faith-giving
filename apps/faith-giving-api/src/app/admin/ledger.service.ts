import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  GiftAmounts,
  LedgerPage,
  LedgerRow,
  LedgerScope,
} from '@faith-giving/faith-giving.model';
import { DataSource } from 'typeorm';

const pageSize = 50;

// Group allocations before joining gifts so a mixed or multi-fund payment is counted once.
const scopeQuery = `
  WITH allocations AS (
    SELECT o."givingId", sum(o.amount * 100)::bigint AS offering,
      string_agg(CASE
        WHEN f.label = 'Other' AND NOT f.is_project AND nullif(trim(o.other), '') IS NOT NULL
          THEN 'Other - ' || o.other
        ELSE coalesce(f.label, 'Fund #' || o.type)
      END, ', ' ORDER BY o.created_at, o.id) AS funds
    FROM offering o LEFT JOIN offering_type f ON f.id = o.type
    GROUP BY o."givingId"
  ), gifts AS (
    SELECT g.id, g.created_at, to_char(g.created_at, 'YYYY-MM-DD') AS date,
      coalesce(nullif(trim(concat_ws(' ', i.firstname, i.lastname)), ''), 'Unknown donor') AS donor,
      coalesce(i.email, '') AS email, coalesce(i.phone, '') AS phone,
      coalesce(a.funds, 'Tithing Only') AS funds,
      (g.tithe * 100)::bigint AS tithe, coalesce(a.offering, 0) AS offering,
      g."feeCovered", g.covered_fee_cents, g.paid_cents
    FROM giving g
    LEFT JOIN individual i ON i.id = g."individualId"
    LEFT JOIN allocations a ON a."givingId" = g.id
  ), ledger AS (
    SELECT id, created_at, date, donor, email, phone, funds, tithe, offering,
      covered_fee_cents AS fee, paid_cents AS paid, "feeCovered"
    FROM gifts
    WHERE ($1 = 'all' OR ($1 = 'tithing' AND tithe > 0) OR ($1 = 'offerings' AND offering > 0))
      AND ($2 = '' OR strpos(lower(donor), lower($2)) > 0
        OR strpos(lower(email), lower($2)) > 0 OR strpos(lower(funds), lower($2)) > 0
        OR ($3 <> '' AND strpos(regexp_replace(phone, '[^0-9]', '', 'g'), $3) > 0))
  )`;

function parameters({ type = 'all', search = '' }: Partial<LedgerScope>) {
  if (
    !['all', 'tithing', 'offerings'].includes(type) ||
    typeof search !== 'string' ||
    search.length > 160 ||
    search.includes('\0')
  )
    throw new BadRequestException('Invalid filters');
  const term = search.trim();
  const digits = /^[0-9()+ .-]+$/.test(term) ? term.replace(/\D/g, '') : '';
  return [type, term, digits];
}

type StoredGift = Omit<LedgerRow, 'calculated'> & { feeCovered: boolean };
type HistoricalGroup = { cents: number; count: number };

// Match the checkout's original floating-point rounding, including half-cent ties.
// Convert to integer cents immediately and never round an aggregated fee.
export function historicalFee(cents: number) {
  const gift = cents / 100;
  const fee = gift * 0.022 + 0.3;
  return Math.round(Number((gift + fee).toFixed(2)) * 100) - cents;
}

function ledgerRow({ feeCovered, ...row }: StoredGift): LedgerRow {
  if (row.paid !== null) return { ...row, calculated: false };
  const cents = row.tithe + row.offering;
  const fee = feeCovered ? historicalFee(cents) : 0;
  return { ...row, fee, paid: cents + fee, calculated: true };
}

function includeHistoricalFees(totals: GiftAmounts, groups: HistoricalGroup[]) {
  const calculated = groups.reduce(
    (sum, group) => sum + historicalFee(group.cents) * group.count,
    0
  );
  return {
    ...totals,
    fee: totals.fee + calculated,
    paid: totals.paid + calculated,
  };
}

const rowsQuery = `SELECT id, date, donor, email, phone, funds, tithe, offering, fee, paid, "feeCovered"
  FROM ledger ORDER BY created_at DESC, id DESC`;

@Injectable()
export class LedgerService {
  constructor(private db: DataSource) {}

  async page(scope: Partial<LedgerScope>, value = '1'): Promise<LedgerPage> {
    if (typeof value !== 'string' || !/^[1-9]\d{0,7}$/.test(value))
      throw new BadRequestException('Invalid page');
    const page = Number(value);
    const [result] = await this.db.query(
      `${scopeQuery}
      SELECT count(*)::int AS count, (count(*) FILTER (WHERE paid IS NULL))::int AS "calculatedCount",
        json_build_object(
          'tithe',coalesce(sum(tithe),0),'offering',coalesce(sum(offering),0),
          'fee',coalesce(sum(fee),0),'paid',coalesce(sum(coalesce(paid,tithe + offering)),0)
        ) AS totals,
        coalesce((SELECT json_agg(amounts) FROM (
          SELECT tithe + offering AS cents, count(*) AS count
          FROM ledger WHERE paid IS NULL AND "feeCovered" GROUP BY tithe + offering
        ) amounts), '[]') AS historical,
        coalesce((SELECT json_agg(item) FROM (${rowsQuery} LIMIT $4 OFFSET $5) item), '[]') AS rows
      FROM ledger`,
      [...parameters(scope), pageSize, (page - 1) * pageSize]
    );
    return {
      page,
      pageSize,
      count: result.count,
      calculatedCount: result.calculatedCount,
      totals: includeHistoricalFees(result.totals, result.historical),
      rows: result.rows.map(ledgerRow),
    };
  }

  async exportRows(
    scope: Partial<LedgerScope>,
    adminId: string
  ): Promise<LedgerRow[]> {
    const rows = await this.db.query(
      `${scopeQuery}
      SELECT row_to_json(item) AS gift FROM (${rowsQuery}) item`,
      parameters(scope)
    );
    if (rows.length) {
      await this.db.query(
        'INSERT INTO ledger_export(user_id,record_count) VALUES ($1,$2)',
        [adminId, rows.length]
      );
    }
    return rows.map(({ gift }) => ledgerRow(gift));
  }
}
