import { type EnrichedTransaction } from '@/backend/commonTypes';
import { execFileSync } from 'child_process';
import { describe, expect, test } from 'vitest';
import { isTimezoneTwin, mergeTransactions } from './transactions';

const tx = (overrides: Partial<EnrichedTransaction>): EnrichedTransaction =>
  ({
    type: 'normal',
    status: 'completed',
    date: '2026-12-01T22:00:00.000Z',
    processedDate: '2026-12-01T22:00:00.000Z',
    originalAmount: -50,
    originalCurrency: 'ILS',
    chargedAmount: -50,
    description: 'שופרסל',
    memo: '',
    identifier: 123,
    companyId: 'max',
    accountNumber: '1234',
    hash: '',
    ...overrides,
  }) as EnrichedTransaction;

const withHash = (t: EnrichedTransaction) => ({ ...t, hash: `${t.date}_${t.chargedAmount}_${t.description}` });

// [CUSTOM-TIMEZONE-START]
describe('isTimezoneTwin', () => {
  const israel = tx({});

  test('same transaction dated in New York time (winter, 7h) is a twin', () => {
    expect(isTimezoneTwin(israel, tx({ date: '2026-12-02T05:00:00.000Z' }))).toBe(true);
  });

  test('same transaction dated in New York time (summer, 7h from 21:00Z) is a twin', () => {
    expect(isTimezoneTwin(tx({ date: '2026-09-21T21:00:00.000Z' }), tx({ date: '2026-09-22T04:00:00.000Z' }))).toBe(
      true,
    );
  });

  test('CSV rows without companyId still match', () => {
    expect(isTimezoneTwin(israel, tx({ date: '2026-12-02T05:00:00.000Z', companyId: undefined as never }))).toBe(true);
  });

  test('a day apart (consecutive daily charge) is not a twin', () => {
    expect(isTimezoneTwin(israel, tx({ date: '2026-12-02T22:00:00.000Z' }))).toBe(false);
  });

  test('monthly recurring charge is not a twin', () => {
    expect(isTimezoneTwin(israel, tx({ date: '2027-01-01T22:00:00.000Z' }))).toBe(false);
  });

  test('different amount, description or identifier is not a twin', () => {
    const shifted = '2026-12-02T05:00:00.000Z';
    expect(isTimezoneTwin(israel, tx({ date: shifted, chargedAmount: -51 }))).toBe(false);
    expect(isTimezoneTwin(israel, tx({ date: shifted, description: 'רמי לוי' }))).toBe(false);
    expect(isTimezoneTwin(israel, tx({ date: shifted, identifier: 456 }))).toBe(false);
  });

  test('purchases at different real times (not whole hours apart) are not twins', () => {
    expect(isTimezoneTwin(tx({ date: '2026-12-01T08:15:00.000Z' }), tx({ date: '2026-12-01T09:40:00.000Z' }))).toBe(
      false,
    );
  });
});

describe('mergeTransactions', () => {
  test('does not add a time-zone-shifted copy of an existing transaction', () => {
    const saved = [withHash(tx({}))];
    const incoming = [withHash(tx({ date: '2026-12-02T05:00:00.000Z' }))];
    expect(mergeTransactions(saved, incoming)).toHaveLength(1);
    expect(mergeTransactions(saved, incoming)[0].date).toBe('2026-12-01T22:00:00.000Z');
  });

  test('still adds genuinely new transactions', () => {
    const saved = [withHash(tx({}))];
    const incoming = [withHash(tx({ date: '2026-12-02T22:00:00.000Z', identifier: 124 }))];
    expect(mergeTransactions(saved, incoming)).toHaveLength(2);
  });
});

// Guards against the 6.13.3 regression: israeli-bank-scrapers-core pins Israel time with
// moment-timezone, which only works if it shares one `moment` copy with the scraper.
// Runs in a child process under New York time, like a user abroad.
test('scraper dates are in Israel time even when the computer is set to New York', () => {
  const script = `
    const { createRequire } = require('module');
    const scraperRequire = createRequire(require.resolve('israeli-bank-scrapers-core'));
    scraperRequire('moment-timezone').tz.setDefault('Asia/Jerusalem'); // what BaseScraper.initialize() does
    process.stdout.write(scraperRequire('moment')('02/12/2026', 'DD/MM/YYYY').toISOString());
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: 'America/New_York' },
    encoding: 'utf8',
  });
  expect(out).toBe('2026-12-01T22:00:00.000Z');
});
// [CUSTOM-TIMEZONE-END]
