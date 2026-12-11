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

import { filterTotals, readTransactionsSearch, transactionsCSV } from './transactions-view';
describe('Totals for what the filter shows', () => {
  it('adds spending and money in, leaving out excluded transfers and payments', () => {
    expect(filterTotals(rows)).toEqual([{ currency: 'CAD', spent: 6210 + 485 + 4000, received: 210000 }]);
  });
  it('keeps each currency apart instead of adding dollars of different kinds', () => {
    const mixed = [...rows, t('2026-09-05', 'TARGET', -2500, { currency: 'USD', id: 'usd-1' })];
    expect(filterTotals(mixed)).toEqual([
      { currency: 'CAD', spent: 10695, received: 210000 },
      { currency: 'USD', spent: 2500, received: 0 },
    ]);
  });
  it('is empty when nothing matches', () => {
    expect(filterTotals([])).toEqual([]);
  });
});

describe('Downloading the list shown', () => {
  it('writes one line per transaction with a heading row, amounts in dollars', () => {
    const csv = transactionsCSV([t('2026-09-08', 'IDP PURCHASE - 1234 SHOPPERS DRUG M', -2340, { merchant: 'shoppers drug mart', category: 'health' })]);
    expect(csv.split('\r\n')).toEqual([
      'Date,Store,Statement line,Category,Counted,Amount,Currency',
      '2026-09-08,Shoppers Drug Mart,IDP PURCHASE - 1234 SHOPPERS DRUG M,Health,Yes,-23.40,CAD',
    ]);
  });
  it('quotes commas and quotes, and marks excluded rows', () => {
    const line = transactionsCSV([t('2026-09-20', 'PAYMENT, "THANK YOU"', -50000, { excluded: true, category: 'other' })]).split('\r\n')[1];
    expect(line).toContain('"PAYMENT, ""THANK YOU"""');
    expect(line).toContain(',No,-500.00,');
  });
  it('stops a statement line from running as a spreadsheet formula', () => {
    const line = transactionsCSV([t('2026-09-21', '=HYPERLINK("http://x")', -100), t('2026-09-22', '+1 PAYMENT', -100), t('2026-09-23', '@SUM(A1)', -100)]).split('\r\n').slice(1).join('\n');
    expect(line).not.toMatch(/(^|,)"?[=+@]/m);
    expect(line).toContain("'=HYPERLINK");
  });
});

describe('Opening Transactions from a link', () => {
  it('keeps a known month, category and search', () => {
    expect(readTransactionsSearch({ month: '2026-09', category: 'dining', q: 'tim' })).toEqual({ month: '2026-09', category: 'dining', q: 'tim' });
    expect(readTransactionsSearch({ category: 'excluded' })).toEqual({ category: 'excluded' });
  });
  it('drops anything it does not recognise', () => {
    expect(readTransactionsSearch({ month: '2026-13', category: 'gambling', q: 42, other: 'x' })).toEqual({});
    expect(readTransactionsSearch({ q: 'x'.repeat(200) })).toEqual({ q: 'x'.repeat(80) });
  });
});

describe('Sorting and searching by amount', () => {
  it('sorts by date either way, or by the largest amounts out or in', () => {
    expect(filterTransactions(rows, { sort: 'oldest' }).map(r => r.date)[0]).toBe('2026-08-30');
    expect(filterTransactions(rows, { sort: 'largest-out' }).map(r => r.amount)).toEqual([-50000, -6210, -4000, -485, 210000]);
    expect(filterTransactions(rows, { sort: 'largest-in' }).map(r => r.amount)[0]).toBe(210000);
  });
  it('finds an exact amount, with or without a dollar sign', () => {
    expect(filterTransactions(rows, { search: '62.10' }).map(r => r.amount)).toEqual([-6210]);
    expect(filterTransactions(rows, { search: '$4.85' }).map(r => r.amount)).toEqual([-485]);
    expect(filterTransactions(rows, { search: '2,100.00' }).map(r => r.amount)).toEqual([210000]);
  });
  it('treats a whole number as any amount in that dollar', () => {
    expect(filterTransactions(rows, { search: '62' }).map(r => r.amount)).toEqual([-6210]);
    expect(filterTransactions(rows, { search: '40' }).map(r => r.amount)).toEqual([-4000]);
  });
  it('still finds text that happens to be a number', () => {
    expect(filterTransactions([t('2026-09-01', '7-ELEVEN #33', -300, { merchant: '7 eleven' })], { search: '33' })).toHaveLength(1);
  });
});
