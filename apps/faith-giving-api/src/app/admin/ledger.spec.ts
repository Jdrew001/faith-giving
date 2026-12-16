import { DataSource } from 'typeorm';
import type { LedgerRow } from '@faith-giving/faith-giving.model';
import { exportName, ledgerCsv } from './ledger-csv';
import { historicalFee } from './gift-query';
import { LedgerService } from './ledger.service';

describe('Donation ledger', () => {
  const gift: LedgerRow = {
    id: 'gift-1',
    date: '2026-12-15',
    donor: 'Alex "AJ", Jr.',
    phone: '+18175550123',
    email: 'alex@example.test',
    funds: 'Building, project\r\nMission',
    tithe: 10000,
    offering: 2500,
    fee: 305,
    paid: 12805,
    calculated: true,
  };

  it('formats a dated filename and escapes text without changing numeric fields', () => {
    expect(exportName(new Date('2026-12-15T12:00:00Z'))).toBe(
      'faith-giving-donations-2026-12-15.csv'
    );
    const text = ledgerCsv([gift]);
    expect(text).toContain('"Alex ""AJ"", Jr."');
    expect(text).toContain('"Building, project\r\nMission"');
    expect(text).toContain(
      ',100.00,25.00,3.05,128.05,Online,"gift-1",Calculated\r\n'
    );
  });
  it.each([
    '=1+1',
    ' +bad',
    '-bad',
    '@bad',
    '\ttext',
    '\r=bad',
    '\ntext',
    '＝bad',
  ])('protects formula-like text %j', (funds) => {
    expect(ledgerCsv([{ ...gift, funds }])).toContain('"\'' + funds + '"');
  });
  it('matches checkout rounding on both sides of half-cent boundaries', () => {
    expect([249, 250, 251, 2250, 12500].map(historicalFee)).toEqual([
      35, 35, 36, 80, 305,
    ]);
  });
  it('rejects invalid filters, repeated query values and pages before reading data', async () => {
    const db = { query: jest.fn() };
    const ledger = new LedgerService(db as unknown as DataSource);
    await expect(
      ledger.page({ type: 'unknown' as never })
    ).rejects.toHaveProperty('status', 400);
    await expect(
      ledger.exportRows({ search: [] as never }, 'user')
    ).rejects.toHaveProperty('status', 400);
    await expect(ledger.page({}, '0')).rejects.toHaveProperty('status', 400);
    expect(db.query).not.toHaveBeenCalled();
  });
});
