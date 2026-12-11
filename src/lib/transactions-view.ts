// What the Transactions page shows: filtered by month, category and search text, newest first.
import type { Transaction } from '@/domain/engine';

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
    && (!text || t.description.toLowerCase().includes(text)))
    .sort((a, b) => b.date.localeCompare(a.date));
}
