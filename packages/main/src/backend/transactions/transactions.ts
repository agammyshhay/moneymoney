import { type Transaction } from 'israeli-bank-scrapers-core/lib/transactions';
import _ from 'lodash';
import { type EnrichedTransaction } from '../commonTypes';
import { compareObjectsByDate } from './dates';

const { uniq } = _;

export const unifyHash = (hash: string) =>
  hash
    .replace(/`/g, "'")
    .replace(/00\dZ/, '000Z') // Leumi: Last part of the date is sometimes 000Z, 002Z, 003Z...
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F-\u009F\u200E]/g, '') // Special characters
    .replace('‏', ''); // Special character

const transactionArrayToUnifyHash = (transactions: EnrichedTransaction[]) =>
  transactions.reduce(
    (acc, enrichedTransaction) => {
      acc[unifyHash(enrichedTransaction.hash)] = enrichedTransaction;
      return acc;
    },
    {} as Record<string, EnrichedTransaction>,
  );

export const calculateTransactionHash = (
  { date, chargedAmount, description, memo }: Transaction,
  companyId: string,
  accountNumber: string,
) => {
  return unifyHash(`${date}_${chargedAmount}_${description}_${memo}_${companyId}_${accountNumber}`);
};

// [CUSTOM-TIMEZONE-START]
// A transaction scraped while dates were computed in another time zone gets a date shifted by whole hours, hence a
// different hash. Treat such rows as the same transaction so they aren't exported twice.
const MAX_TIMEZONE_SHIFT_HOURS = 14;
const HOUR_MS = 60 * 60 * 1000;

const twinKey = (t: EnrichedTransaction) =>
  [t.accountNumber, Number(t.chargedAmount), t.description ?? '', t.memo ?? ''].map(String).join('|');

export const isTimezoneTwin = (a: EnrichedTransaction, b: EnrichedTransaction) => {
  if (twinKey(a) !== twinKey(b)) return false;
  // CSV rows don't store companyId, so only compare it (and identifier) when both rows have it
  if (a.companyId && b.companyId && a.companyId !== b.companyId) return false;
  if (a.identifier && b.identifier && String(a.identifier) !== String(b.identifier)) return false;
  const diff = Math.abs(new Date(a.date).getTime() - new Date(b.date).getTime());
  return diff > 0 && diff <= MAX_TIMEZONE_SHIFT_HOURS * HOUR_MS && diff % HOUR_MS === 0;
};
// [CUSTOM-TIMEZONE-END]

export const mergeTransactions = (a: EnrichedTransaction[], b: EnrichedTransaction[]) => {
  const aObj = transactionArrayToUnifyHash(a);
  const bObj = transactionArrayToUnifyHash(b);

  // [CUSTOM-TIMEZONE-START] drop incoming rows that are a time-zone-shifted copy of an existing row
  const existingByKey = new Map<string, EnrichedTransaction[]>();
  for (const t of Object.values(aObj)) {
    const key = twinKey(t);
    existingByKey.set(key, [...(existingByKey.get(key) ?? []), t]);
  }
  for (const [hash, t] of Object.entries(bObj)) {
    if (!aObj[hash] && (existingByKey.get(twinKey(t)) ?? []).some((existing) => isTimezoneTwin(existing, t))) {
      delete bObj[hash];
    }
  }
  // [CUSTOM-TIMEZONE-END]

  const hashes = uniq(Object.keys(aObj).concat(...Object.keys(bObj)));

  const mergedObj = hashes.reduce((merged: Record<string, EnrichedTransaction>, hash: string) => {
    merged[hash] = { ...aObj[hash], ...bObj[hash] };
    return merged;
  }, {});
  return Object.values(mergedObj);
};

export const filterExistedHashes = (transactions: EnrichedTransaction[], existingHashes: string[]) => {
  const unifiedExistingHashs = existingHashes.map(unifyHash);
  return transactions.filter(({ hash }) => !unifiedExistingHashs.includes(unifyHash(hash)));
};

export const sortByDate = (transactions: EnrichedTransaction[]) => transactions.sort(compareObjectsByDate);
