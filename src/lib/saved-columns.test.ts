import { describe, expect, it } from 'vitest';
import type { Mapping } from '@/domain/engine';
import { recallColumns, rememberColumns } from './saved-columns';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), dump: () => [...m.values()].join(' ') }; };
const headers = ['Posted', 'Details', 'Money out', 'Money in', 'Balance'];
const mapping: Mapping = { date: 'Posted', description: 'Details', amount: '', debit: 'Money out', credit: 'Money in', dateOrder: 'DMY', expensePositive: true };

describe('Remembered column choices', () => {
  it('gives back the columns you confirmed for a file with the same headings', () => {
    const store = memory();
    rememberColumns(store, headers, mapping);
    expect(recallColumns(store, [...headers])).toEqual(mapping);
    expect(recallColumns(store, ['Date', 'Description', 'Amount'])).toBeNull();
  });
  it('keeps only column names and settings, never rows or amounts', () => {
    const store = memory();
    rememberColumns(store, headers, mapping);
    expect(store.dump()).not.toMatch(/\d+\.\d{2}/);
    expect(Object.keys(JSON.parse(store.dump())).sort()).toEqual(['amount', 'credit', 'dateOrder', 'debit', 'description', 'expensePositive', 'date'].sort());
  });
  it('ignores saved choices that no longer match the file, and blocked or broken storage', () => {
    const store = memory();
    store.setItem(`pocketplan:columns:${headers.join('|')}`, JSON.stringify({ ...mapping, date: 'Gone' }));
    expect(recallColumns(store, headers)).toBeNull();
    store.setItem(`pocketplan:columns:${headers.join('|')}`, '{not json');
    expect(recallColumns(store, headers)).toBeNull();
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(() => rememberColumns(blocked, headers, mapping)).not.toThrow();
    expect(recallColumns(blocked, headers)).toBeNull();
    expect(recallColumns(store, [])).toBeNull();
  });
});
