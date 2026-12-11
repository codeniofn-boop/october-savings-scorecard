// Remembers which columns you picked for a bank's export, so the next file with the same headings
// is ready to go. Only column names and two settings are kept in this browser, never rows or amounts.
import type { Mapping } from '@/domain/engine';

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };
const keyFor = (headers: string[]) => `pocketplan:columns:${headers.join('|')}`;
const fields = ['date', 'description', 'amount', 'debit', 'credit'] as const;

export function rememberColumns(store: Store, headers: string[], mapping: Mapping) {
  if (!headers.length) return;
  const { date, description, amount, debit, credit, dateOrder, expensePositive } = mapping;
  try { store.setItem(keyFor(headers), JSON.stringify({ date, description, amount, debit, credit, dateOrder, expensePositive })); } catch { /* storage blocked: nothing to remember */ }
}

export function recallColumns(store: Store, headers: string[]): Mapping | null {
  if (!headers.length) return null;
  try {
    const saved = JSON.parse(store.getItem(keyFor(headers)) ?? 'null') as Mapping | null;
    if (!saved || typeof saved !== 'object') return null;
    const valid = fields.every(f => typeof saved[f] === 'string' && (saved[f] === '' || headers.includes(saved[f])))
      && (saved.dateOrder === 'MDY' || saved.dateOrder === 'DMY') && typeof saved.expensePositive === 'boolean'
      && !!saved.date && !!saved.description && (!!saved.amount || !!saved.debit || !!saved.credit);
    return valid ? { date: saved.date, description: saved.description, amount: saved.amount, debit: saved.debit, credit: saved.credit, dateOrder: saved.dateOrder, expensePositive: saved.expensePositive } : null;
  } catch { return null; }
}
