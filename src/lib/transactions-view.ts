// What the Transactions page shows: filtered by month, category and search text, newest first.
import { categories, categoryLabels, type Category, type Currency, type Transaction } from '@/domain/engine';
import { displayMerchantName } from '@/domain/merchant';

const monthName = (month: string) => new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Every month that has a transaction, newest first. */
export function transactionMonths(rows: Pick<Transaction, 'date'>[]) {
  return [...new Set(rows.map(r => r.date.slice(0, 7)))].sort().reverse().map(value => ({ value, label: monthName(value) }));
}

/** month: "YYYY-MM" or "all"; category: a category, "excluded" or "all"; search: matched against the statement description. */
export type TransactionSort = 'newest' | 'oldest' | 'largest-out' | 'largest-in';
export const transactionSorts: [TransactionSort, string][] = [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['largest-out', 'Largest spending'], ['largest-in', 'Largest money in']];

/** "23.40", "$23.40" or "2,100.00" finds that amount; a whole number like "23" finds any amount from $23.00 to $23.99. */
function amountMatcher(text: string): ((cents: number) => boolean) | null {
  const m = text.replace(/[$\s]/g, '').match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const dollars = Number(m[1]!.replace(/,/g, ''));
  if (m[2] === undefined) return cents => Math.floor(Math.abs(cents) / 100) === dollars;
  const wanted = dollars * 100 + Number(m[2].padEnd(2, '0'));
  return cents => Math.abs(cents) === wanted;
}

const sorters: Record<TransactionSort, (a: Transaction, b: Transaction) => number> = {
  newest: (a, b) => b.date.localeCompare(a.date),
  oldest: (a, b) => a.date.localeCompare(b.date),
  'largest-out': (a, b) => a.amount - b.amount || b.date.localeCompare(a.date),
  'largest-in': (a, b) => b.amount - a.amount || b.date.localeCompare(a.date),
};

export function filterTransactions<T extends Transaction>(rows: T[], { month = 'all', category = 'all', search = '', sort = 'newest' }: { month?: string; category?: string; search?: string; sort?: TransactionSort }): T[] {
  const text = search.trim().toLowerCase();
  const amount = amountMatcher(text);
  return rows.filter(t => (month === 'all' || t.date.startsWith(`${month}-`))
    && (category === 'all' || (category === 'excluded' ? t.excluded : t.category === category))
    && (!text || t.description.toLowerCase().includes(text) || displayMerchantName(t.merchant, t.category).toLowerCase().includes(text) || (amount?.(t.amount) ?? false)))
    .sort(sorters[sort] ?? sorters.newest);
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
