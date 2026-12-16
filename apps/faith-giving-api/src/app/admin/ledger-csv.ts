import type { LedgerRow } from '@faith-giving/faith-giving.model';

const headings = [
  'Date',
  'Donor',
  'Email',
  'Phone',
  'Category / Fund',
  'Tithing',
  'Offering',
  'Fee Covered',
  'Total Paid',
  'Source',
  'Receipt ID',
  'Amount Status',
];

function cell(value: string) {
  // Quoting alone does not stop spreadsheet formula evaluation.
  const safe =
    /^[\s\p{Cc}]*[=+@\-＝＋－＠]/u.test(value) || /^[\t\r\n]/.test(value)
      ? "'" + value
      : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function dollars(cents: number) {
  return (cents / 100).toFixed(2);
}

export function ledgerCsv(rows: LedgerRow[]) {
  const lines = rows.map((row) =>
    [
      cell(row.date),
      cell(row.donor),
      cell(row.email),
      cell(row.phone),
      cell(row.funds),
      dollars(row.tithe),
      dollars(row.offering),
      dollars(row.fee),
      dollars(row.paid),
      'Online',
      cell(row.id),
      row.calculated ? 'Calculated' : 'Confirmed',
    ].join(',')
  );
  return [headings.join(','), ...lines, ''].join('\r\n');
}

export function exportName(now = new Date()) {
  return 'faith-giving-donations-' + now.toISOString().slice(0, 10) + '.csv';
}
