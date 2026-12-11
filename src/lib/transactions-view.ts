// What the Transactions page shows: filtered by month, category and search text, newest first.
import { categories, categoryLabels, type Category, type Currency, type Transaction } from '@/domain/engine';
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

/** Money out and money in for the rows shown, one entry per currency, leaving out excluded transfers and card payments. */
export function filterTotals(rows: Pick<Transaction, 'amount' | 'currency' | 'excluded'>[]) {
  const totals = new Map<Currency, { currency: Currency; spent: number; received: number }>();
  for (const r of rows) {
    if (r.excluded) continue;
    const entry = totals.get(r.currency) ?? { currency: r.currency, spent: 0, received: 0 };
    if (r.amount < 0) entry.spent -= r.amount; else entry.received += r.amount;
    totals.set(r.currency, entry);
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

// Spreadsheets run a cell that starts with = + - or @ as a formula, so text cells starting that way get a leading apostrophe.
const textCell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The rows shown, as a CSV file a spreadsheet can open. */
export function transactionsCSV(rows: Pick<Transaction, 'date' | 'merchant' | 'description' | 'category' | 'excluded' | 'amount' | 'currency'>[]) {
  const lines = rows.map(r => [
    r.date,
    textCell(displayMerchantName(r.merchant, r.category)),
    textCell(r.description),
    textCell(categoryLabels[r.category]),
    r.excluded ? 'No' : 'Yes',
    (r.amount / 100).toFixed(2),
    r.currency,
  ].join(','));
  return ['Date,Store,Statement line,Category,Counted,Amount,Currency', ...lines].join('\r\n');
}

export interface TransactionsSearch { month?: string; category?: Category | 'excluded'; q?: string }

/** Reads a link's ?month=&category=&q=, keeping only values the page understands. */
export function readTransactionsSearch(search: Record<string, unknown>): TransactionsSearch {
  const { month, category, q } = search;
  const out: TransactionsSearch = {};
  if (typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) out.month = month;
  if (typeof category === 'string' && (category === 'excluded' || (categories as readonly string[]).includes(category))) out.category = category as Category | 'excluded';
  if (typeof q === 'string' && q.trim()) out.q = q.trim().slice(0, 80);
  return out;
}
