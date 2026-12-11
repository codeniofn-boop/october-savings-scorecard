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
