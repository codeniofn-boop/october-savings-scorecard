import type { Commitment, Currency, Transaction } from './engine';

export const defaultCurrency: Currency = 'CAD';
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