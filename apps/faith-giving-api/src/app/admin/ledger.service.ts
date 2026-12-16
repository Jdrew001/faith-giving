import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  LedgerPage,
  LedgerRow,
  LedgerScope,
} from '@faith-giving/faith-giving.model';
import { DataSource } from 'typeorm';

import {
  giftsQuery,
  amountTotals,
  historicalGroups,
  matchesSearch,
  pageNumber,
  searchValues,
  historicalFee,
  includeHistoricalFees,
  pageSize,
} from './gift-query';

const scopeQuery = `${giftsQuery}, ledger AS (
    SELECT id, created_at, date, donor, email, phone, funds, tithe, offering, fee, paid, "feeCovered"
    FROM gifts
    WHERE ($3 = 'all' OR ($3 = 'tithing' AND tithe > 0) OR ($3 = 'offerings' AND offering > 0))
      AND ${matchesSearch}
  )`;

function parameters({ type = 'all', search }: Partial<LedgerScope>) {
  if (!['all', 'tithing', 'offerings'].includes(type))
    throw new BadRequestException('Invalid filters');
  return [...searchValues(search), type];
}

type StoredGift = Omit<LedgerRow, 'calculated'> & { feeCovered: boolean };
function ledgerRow({ feeCovered, ...row }: StoredGift): LedgerRow {
  if (row.paid !== null) return { ...row, calculated: false };
  const cents = row.tithe + row.offering;
  const fee = feeCovered ? historicalFee(cents) : 0;
  return { ...row, fee, paid: cents + fee, calculated: true };
}

const rowsQuery = `SELECT id, date, donor, email, phone, funds, tithe, offering, fee, paid, "feeCovered"
  FROM ledger ORDER BY created_at DESC, id DESC`;

@Injectable()
export class LedgerService {
  constructor(private db: DataSource) {}

  async page(scope: Partial<LedgerScope>, value = '1'): Promise<LedgerPage> {
    const page = pageNumber(value);
    const [result] = await this.db.query(
      `${scopeQuery}
      SELECT count(*)::int AS count, (count(*) FILTER (WHERE paid IS NULL))::int AS "calculatedCount",
        ${amountTotals} AS totals,
        ${historicalGroups('ledger')} AS historical,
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
