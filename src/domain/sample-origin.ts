import type { Commitment, Currency, Transaction } from './engine';

export const defaultCurrency: Currency = 'CAD';
/** The sample statements in public/samples are Canadian, in CAD (scripts/generate-samples.ts). */
export const sampleCurrency: Currency = 'CAD';
export function onlySampleRows(rows: Transaction[]) {
  return rows.length > 0 && rows.every(row => row.sample);
}
export function commitmentIsSample(rows: Transaction[], commitment: Commitment, currency: Currency) {
  const start = new Date(`${commitment.startedMonth}-01T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - 3);
  const first = start.toISOString().slice(0, 7);
  return onlySampleRows(rows.filter(t => t.currency === currency && !t.excluded && t.amount < 0 && t.category === commitment.category &&
    (!commitment.merchant || t.merchant === commitment.merchant) && t.date.slice(0, 7) >= first && t.date.slice(0, 7) < commitment.startedMonth));
}
export function scorecardIsSample(rows: Transaction[], currency: Currency, month: string, commitments: Commitment[]) {
  return onlySampleRows(rows.filter(t => t.currency === currency && t.date.slice(0, 7) <= month)) &&
    commitments.filter(c => (c.currency ?? currency) === currency).every(c => c.sample === true);
}
export function keepRealRecords<T extends { sample?: boolean }>(rows: T[]) {
  return rows.filter(row => row.sample !== true);
}
/** The currency to open on: the latest real (uploaded) row wins, then the latest sample row, then the default. Sample data must never open on an empty currency. */
export function preferredCurrency(rows: Transaction[]): Currency {
  const latest = (list: Transaction[]) => [...list].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.currency;
  return latest(rows.filter(row => !row.sample)) ?? latest(rows) ?? defaultCurrency;
}
