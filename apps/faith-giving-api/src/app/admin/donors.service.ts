import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  DonorDirectoryPage,
  DonorProfile,
  DonorSummary,
} from '@faith-giving/faith-giving.model';
import { DataSource } from 'typeorm';
import {
  amountTotals,
  fundLabel,
  giftsQuery,
  historicalGroups,
  includeHistoricalFees,
  matchesSearch,
  pageNumber,
  pageSize,
  searchValues,
} from './gift-query';

// Compute the status and all amounts from individual gifts, before any UI filtering.
const summaryColumns = `
  donor_id AS id, donor, email, phone,
  min(date) AS "firstGift", max(date) AS "lastGift",
  count(*)::int AS "giftCount",
  (count(*) FILTER (WHERE tithe > 0))::int AS "titheCount",
  (count(*) FILTER (WHERE "feeCovered"))::int AS "coveredCount",
  (count(*) FILTER (WHERE paid IS NULL))::int AS "calculatedCount",
  ${amountTotals} AS totals,
  coalesce(json_agg(tithe + offering) FILTER (WHERE paid IS NULL AND "feeCovered"), '[]') AS historical`;
const groupDonor = 'GROUP BY donor_id, donor, email, phone';

type DonorRecord = Omit<DonorSummary, 'status'> & {
  firstGift: string;
  titheCount: number;
  coveredCount: number;
  historical: number[];
};

function summary(row: DonorRecord): DonorSummary {
  const { id, donor, email, phone, lastGift, giftCount, calculatedCount } = row;
  return {
    id,
    donor,
    email,
    phone,
    lastGift,
    giftCount,
    calculatedCount,
    status:
      giftCount === 1
        ? 'First-Time Donor'
        : row.titheCount >= 2
        ? 'Recurring Tither'
        : 'Repeat Donor',
    totals: includeHistoricalFees(
      row.totals,
      row.historical.map((cents) => ({ cents, count: 1 }))
    ),
  };
}

@Injectable()
export class DonorsService {
  constructor(private db: DataSource) {}

  async page(search = '', value = '1'): Promise<DonorDirectoryPage> {
    const page = pageNumber(value);
    // Match identities first. A fund match must retain all the donor's other gifts.
    const [result] = await this.db.query(
      `${giftsQuery}, identities AS (
        SELECT donor_id, max(created_at) AS latest FROM gifts
        WHERE donor_id IS NOT NULL GROUP BY donor_id HAVING bool_or(${matchesSearch})
      ), matched AS (
        SELECT gifts.* FROM gifts JOIN identities USING (donor_id)
      ), selected AS (
        SELECT donor_id FROM identities ORDER BY latest DESC, donor_id
        LIMIT $3 OFFSET $4
      ), rows AS (
        SELECT ${summaryColumns}, max(created_at) AS latest
        FROM matched JOIN selected USING (donor_id) ${groupDonor}
      )
      SELECT (SELECT count(*)::int FROM identities) AS count, count(*)::int AS "giftCount",
        (count(*) FILTER (WHERE paid IS NULL))::int AS "calculatedCount",
        ${amountTotals} AS totals, ${historicalGroups('matched')} AS historical,
        coalesce((SELECT json_agg(r ORDER BY latest DESC, id) FROM rows r), '[]') AS rows
      FROM matched`,
      [...searchValues(search), pageSize, (page - 1) * pageSize]
    );
    return {
      page,
      pageSize,
      count: result.count,
      giftCount: result.giftCount,
      calculatedCount: result.calculatedCount,
      totals: includeHistoricalFees(result.totals, result.historical),
      rows: result.rows.map(summary),
    };
  }

  async profile(id: string): Promise<DonorProfile> {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
      throw new NotFoundException();

    const [row] = await this.db.query(
      `${giftsQuery}
      SELECT ${summaryColumns}, (
        SELECT ${fundLabel} AS label
        FROM offering o JOIN giving g ON g.id = o."givingId"
        LEFT JOIN offering_type f ON f.id = o.type
        WHERE g."individualId" = $1
        GROUP BY 1, o.type
        ORDER BY sum(o.amount) DESC, 1, o.type LIMIT 1
      ) AS "topFund"
      FROM gifts WHERE donor_id = $1 ${groupDonor}`,
      [id]
    );
    if (!row) throw new NotFoundException();

    const donor = summary(row);
    const { tithe, offering, paid } = donor.totals;
    const net = tithe + offering;
    const tithePercent = net ? Math.round((tithe * 100) / net) : 0;
    return {
      ...donor,
      firstGift: row.firstGift,
      topFund: row.topFund,
      averageGift: Math.round(paid / donor.giftCount),
      coveredPercent: Math.round((row.coveredCount * 100) / donor.giftCount),
      tithePercent,
      offeringPercent: net ? 100 - tithePercent : 0,
    };
  }
}
