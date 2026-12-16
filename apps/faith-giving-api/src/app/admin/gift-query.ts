import { BadRequestException } from '@nestjs/common';
import type { GiftAmounts } from '@faith-giving/faith-giving.model';

export const fundLabel = `CASE
        WHEN f.label = 'Other' AND NOT f.is_project AND nullif(trim(o.other), '') IS NOT NULL
          THEN 'Other - ' || o.other
        ELSE coalesce(f.label, 'Fund #' || o.type)
      END`;

export const pageSize = 50;

// Group allocations before joining gifts so a mixed or multi-fund payment is counted once.
export const giftsQuery = `
  WITH allocations AS (
    SELECT o."givingId", sum(o.amount * 100)::bigint AS offering,
      string_agg(${fundLabel}, ', ' ORDER BY o.created_at, o.id) AS funds
    FROM offering o LEFT JOIN offering_type f ON f.id = o.type
    GROUP BY o."givingId"
  ), gifts AS (
    SELECT g.id, i.id AS donor_id, g.created_at, to_char(g.created_at, 'YYYY-MM-DD') AS date,
      coalesce(nullif(trim(concat_ws(' ', i.firstname, i.lastname)), ''), 'Unknown donor') AS donor,
      coalesce(i.email, '') AS email, coalesce(i.phone, '') AS phone,
      coalesce(a.funds, 'Tithing Only') AS funds,
      (g.tithe * 100)::bigint AS tithe, coalesce(a.offering, 0) AS offering,
      g."feeCovered", g.covered_fee_cents AS fee, g.paid_cents AS paid
    FROM giving g
    LEFT JOIN individual i ON i.id = g."individualId"
    LEFT JOIN allocations a ON a."givingId" = g.id
  )`;

export const matchesSearch = `($1 = '' OR strpos(lower(donor), lower($1)) > 0
        OR strpos(lower(email), lower($1)) > 0 OR strpos(lower(funds), lower($1)) > 0
        OR ($2 <> '' AND strpos(regexp_replace(phone, '[^0-9]', '', 'g'), $2) > 0))`;

export const amountTotals = `json_build_object(
          'tithe',coalesce(sum(tithe),0),'offering',coalesce(sum(offering),0),
          'fee',coalesce(sum(fee),0),'paid',coalesce(sum(coalesce(paid,tithe + offering)),0)
        )`;

// The table name is a fixed CTE identifier, never a request parameter.
export function historicalGroups(source: 'ledger' | 'matched') {
  return `coalesce((SELECT json_agg(amounts) FROM (
          SELECT tithe + offering AS cents, count(*) AS count
          FROM ${source} WHERE paid IS NULL AND "feeCovered" GROUP BY tithe + offering
        ) amounts), '[]')`;
}

export function pageNumber(value = '1') {
  if (typeof value !== 'string' || !/^[1-9]\d{0,7}$/.test(value))
    throw new BadRequestException('Invalid page');
  return Number(value);
}

export function searchValues(search = '') {
  if (
    typeof search !== 'string' ||
    search.length > 160 ||
    search.includes('\0')
  )
    throw new BadRequestException('Invalid filters');
  const term = search.trim();
  const digits = /^[0-9()+ .-]+$/.test(term) ? term.replace(/\D/g, '') : '';
  return [term, digits];
}

export type HistoricalGroup = { cents: number; count: number };

// Match the checkout's original floating-point rounding, including half-cent ties.
// Convert to integer cents immediately and never round an aggregated fee.
export function historicalFee(cents: number) {
  const gift = cents / 100;
  const fee = gift * 0.022 + 0.3;
  return Math.round(Number((gift + fee).toFixed(2)) * 100) - cents;
}

export function includeHistoricalFees(
  totals: GiftAmounts,
  groups: HistoricalGroup[]
) {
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
