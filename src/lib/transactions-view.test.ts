import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/domain/engine';
import { filterTransactions, transactionMonths } from './transactions-view';

const t = (date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `${date}|${description}`, date, merchant: description.toLowerCase(), description, amount, currency: 'CAD', category: amount > 0 ? 'income' : 'groceries', excluded: false, sample: false, ...extra });

const rows = [
  t('2026-08-30', 'LOBLAWS #1234', -6210),
  t('2026-09-03', 'TIM HORTONS #2241', -485, { category: 'dining' }),
  t('2026-09-15', 'PAYROLL DEPOSIT', 210000),
  t('2026-09-20', 'TRANSFER TO SAVINGS', -50000, { excluded: true, category: 'other' }),
  t('2026-10-01', 'LOBLAWS #1234', -4000),
];

describe('Transactions page filters', () => {
  it('lists each month once, newest first, with a readable name', () => {
    expect(transactionMonths(rows)).toEqual([
      { value: '2026-10', label: 'October 2026' },
      { value: '2026-09', label: 'September 2026' },
      { value: '2026-08', label: 'August 2026' },
    ]);
  });
  it('filters by month, newest first', () => {
    expect(filterTransactions(rows, { month: '2026-09' }).map(r => r.date)).toEqual(['2026-09-20', '2026-09-15', '2026-09-03']);
  });
  it('combines month, category and search', () => {
    expect(filterTransactions(rows, { month: '2026-09', category: 'dining' }).map(r => r.description)).toEqual(['TIM HORTONS #2241']);
    expect(filterTransactions(rows, { search: 'loblaws' }).map(r => r.date)).toEqual(['2026-10-01', '2026-08-30']);
    expect(filterTransactions(rows, { category: 'excluded' }).map(r => r.description)).toEqual(['TRANSFER TO SAVINGS']);
  });
  it('shows everything when no filter is set', () => {
    expect(filterTransactions(rows, {})).toHaveLength(5);
    expect(filterTransactions(rows, { month: 'all', category: 'all', search: '' })).toHaveLength(5);
  });
});

import { rowLabels, spansYears } from './transactions-view';
describe('Transactions rows read as stores', () => {
  it('shows the clean store name first and the statement line under it', () => {
    const row = t('2026-09-08', 'IDP PURCHASE - 1234 SHOPPERS DRUG M', -2340, { merchant: 'shoppers drug mart', category: 'health' });
    expect(rowLabels(row, false)).toEqual({ store: 'Shoppers Drug Mart', line: 'IDP PURCHASE - 1234 SHOPPERS DRUG M', initial: 'S', date: 'Sep 8' });
  });
  it('starts the badge with the first character of the store, never a bracket', () => {
    expect(rowLabels(t('2026-09-03', '[DN]TIM HORTONS #2241', -485, { merchant: 'tim hortons' }), false).initial).toBe('T');
    expect(rowLabels(t('2026-09-03', '7-ELEVEN #33', -300, { merchant: '7 eleven' }), false).initial).toBe('7');
  });
  it('hides a repeated statement line when it says the same as the store name', () => {
    expect(rowLabels(t('2026-09-15', 'PAYROLL DEPOSIT', 210000, { merchant: 'payroll deposit' }), false).line).toBe('');
  });
  it('adds the year to dates only when the list covers more than one year', () => {
    expect(spansYears([t('2025-12-30', 'A', -1), t('2026-01-02', 'B', -1)])).toBe(true);
    expect(spansYears(rows)).toBe(false);
    expect(rowLabels(t('2025-12-30', 'LOBLAWS', -100, { merchant: 'loblaws' }), true).date).toBe('Dec 30, 2025');
  });
  it('finds a purchase by its store name as well as its statement line', () => {
    const list = [t('2026-09-08', 'IDP PURCHASE - 1234 SHOPPERS DRUG M', -2340, { merchant: 'shoppers drug mart', category: 'health' })];
    expect(filterTransactions(list, { search: 'shoppers drug mart' })).toHaveLength(1);
    expect(filterTransactions(list, { search: 'idp purchase' })).toHaveLength(1);
  });
});
