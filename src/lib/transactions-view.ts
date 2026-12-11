// What the Transactions page shows: filtered by month, category and search text, newest first.
import type { Transaction } from '@/domain/engine';
import { displayMerchantName } from '@/domain/merchant';

const monthName = (month: string) => new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Every month that has a transaction, newest first. */
export function transactionMonths(rows: Pick<Transaction, 'date'>[]) {
  return [...new Set(rows.map(r => r.date.slice(0, 7)))].sort().reverse().map(value => ({ value, label: monthName(value) }));
}

/** month: "YYYY-MM" or "all"; category: a category, "excluded" or "all"; search: matched against the statement description. */
export function filterTransactions<T extends Transaction>(rows: T[], { month = 'all', category = 'all', search = '' }: { month?: string; category?: string; search?: string }): T[] {
  const text = search.trim().toLowerCase();
  return rows.filter(t => (month === 'all' || t.date.startsWith(`${month}-`))
    && (category === 'all' || (category === 'excluded' ? t.excluded : t.category === category))
    && (!text || t.description.toLowerCase().includes(text) || displayMerchantName(t.merchant, t.category).toLowerCase().includes(text)))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** True when the rows cover more than one calendar year, so dates need the year. */
export const spansYears = (rows: Pick<Transaction, 'date'>[]) => new Set(rows.map(r => r.date.slice(0, 4))).size > 1;

/** What one row shows: the clean store name, the statement line under it (unless it says the same), a badge character and the date. */
export function rowLabels(t: Pick<Transaction, 'date' | 'merchant' | 'description' | 'category'>, withYear: boolean) {
  const store = displayMerchantName(t.merchant, t.category);
  const plain = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  const date = new Date(`${t.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  return { store, line: plain(t.description) === plain(store) ? '' : t.description, initial: (store.match(/[A-Za-z0-9]/)?.[0] ?? '·').toUpperCase(), date };
}
