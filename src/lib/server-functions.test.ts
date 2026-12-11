import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { buildQuarterlyReport } from '@/domain/quarterly';
import { narrativeInput, templateNarrative, type NarrativeInput } from '@/domain/narrative';
import { coordinatesSchema, locationQuerySchema } from '@/domain/limits';
import type { Transaction } from '@/domain/engine';
import { recorded, runValidator, type RecordedServerFn } from '@/test/server-fn-recorder';
import * as savings from './savings.functions';
import * as narrative from './narrative.functions';
import * as location from './location.functions';

// Record how each server function is built (middleware, input check, handler) instead of wiring it to a real server.
vi.mock('@tanstack/react-start', async original => {
  const { withRecordedServerFns } = await import('@/test/server-fn-recorder');
  return withRecordedServerFns(await original<object>());
});
const { deleteUser } = vi.hoisted(() => ({ deleteUser: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { auth: { admin: { deleteUser } } } }));
vi.mock('@/lib/narrative.server', () => ({
  generateNarrative: async (input: NarrativeInput) => ({ report: templateNarrative(input), source: 'template', fallbackReason: null }),
}));

const schema = (fn: unknown) => recorded(fn).validator as unknown as z.ZodType;
const accepts = (fn: unknown, input: unknown) => schema(fn).safeParse(input).success;
const serverFns = (module: Record<string, unknown>) =>
  Object.entries(module).filter((entry): entry is [string, RecordedServerFn] => typeof entry[1] === 'function' && 'handler' in entry[1]);

const transaction = { id: 'CAD|2026-09-02|loblaws|-8215|1', date: '2026-09-02', merchant: 'loblaws', description: 'LOBLAWS TORONTO', amount: -8215, currency: 'CAD', category: 'groceries', excluded: false, sample: false };
const goal = { name: 'Emergency fund', amount: 500000, date: '2027-06-01', income: null, startingSavings: 0, currency: 'CAD' };
const commitment = { id: 'groceries-reduce', category: 'groceries', title: 'Trim groceries', description: 'Plan meals for the week.', baseline: 60000, target: 50000, savings: 10000, difficulty: 'Easy', metric: 'spend', startedMonth: '2026-10', currency: 'CAD' };
const scorecard = { month: '2026-09', goal, saved: 25000, cumulative: 25000, projected: '2027-06-01', adjustment: 'Keep going.', results: [{ ...commitment, actual: 48000, status: 'met' }] };
const profile = { homeArea: 'Toronto, ON', secondArea: null, trips: [{ area: 'Montréal, QC', start: '2026-08-01', end: '2026-08-04', purchases: 6 }], habits: [{ kind: 'weekend', title: 'Weekend dining', detail: 'Most dining is on Saturdays.', count: 9 }], answers: { householdSize: 2, transport: 'transit-pass' }, roundedLocation: { lat: 43.65, lon: -79.38 } };
const review = { suggestionId: 'subscriptions:netflix:cancel', dismissed: false, target: 0, actualPrice: 1699 };
const purchase = (id: string, date: string): Transaction => ({ ...transaction, id, date, amount: -20000, currency: 'CAD', category: 'groceries' });
const quarterInput = narrativeInput(buildQuarterlyReport([purchase('a', '2026-07-01'), purchase('b', '2026-07-15'), purchase('c', '2026-07-29')], { ...goal, currency: 'CAD' }), 'Toronto', []);

describe('Saving transactions: input check', () => {
  const ok = (transactions: unknown[], sourceFormat = 'csv') => accepts(savings.saveTransactionsFn, { transactions, sourceFormat });
  it('accepts a realistic upload, from one row up to 5,000', () => {
    expect(ok([transaction])).toBe(true);
    expect(ok([transaction, { ...transaction, id: 'x|2', amount: 250000, category: 'income' }], 'pdf')).toBe(true);
    expect(ok(Array.from({ length: 5000 }, (_, i) => ({ ...transaction, id: `row-${i}` })))).toBe(true);
  });
  it('rejects an empty or oversized upload and unknown sources', () => {
    expect(ok([])).toBe(false);
    expect(ok(Array.from({ length: 5001 }, (_, i) => ({ ...transaction, id: `row-${i}` })))).toBe(false);
    expect(ok([transaction], 'xlsx')).toBe(false);
    expect(accepts(savings.saveTransactionsFn, { transactions: transaction, sourceFormat: 'csv' })).toBe(false);
  });
  it.each([
    ['an unknown currency', { currency: 'EUR' }],
    ['an unknown category', { category: 'gambling' }],
    ['a date in bank format', { date: '09/02/2026' }],
    ['a date without padding', { date: '2026-9-2' }],
    ['a date with a time', { date: '2026-09-02T10:00:00Z' }],
    ['fractional cents', { amount: -82.15 }],
    ['an amount as text', { amount: '-8215' }],
    ['an unsafe integer', { amount: Number.MAX_SAFE_INTEGER + 2 }],
    ['an amount that is not a number', { amount: Number.NaN }],
    ['an empty id', { id: '' }],
    ['an id over 500 characters', { id: 'x'.repeat(501) }],
    ['an empty description', { description: '' }],
    ['a description over 400 characters', { description: 'x'.repeat(401) }],
    ['a merchant over 250 characters', { merchant: 'x'.repeat(251) }],
    ['excluded as text', { excluded: 'no' }],
    ['a missing sample flag', { sample: undefined }],
  ])('rejects a row with %s', (_, change) => {
    expect(ok([{ ...transaction, ...change }])).toBe(false);
  });
  it('drops an account id sent with the rows, so a row cannot name another account', () => {
    const parsed = schema(savings.saveTransactionsFn).parse({ transactions: [{ ...transaction, user_id: 'user-b' }], sourceFormat: 'csv', userId: 'user-b' });
    expect(JSON.stringify(parsed)).not.toContain('user-b');
  });
  // Input-check gap (low): the date pattern checks the shape only, so impossible days pass here and are refused later by the database with a generic error.
  it('rejects impossible calendar dates', () => {
    for (const date of ['2026-02-30', '2026-13-01', '2026-00-10']) expect(ok([{ ...transaction, date }])).toBe(false);
  });
});

describe('Goals, rules, reviews and commitments: input checks', () => {
  it('accepts a realistic goal and rejects bad amounts, names, dates and currencies', () => {
    expect(accepts(savings.saveGoalFn, goal)).toBe(true);
    expect(accepts(savings.saveGoalFn, { ...goal, income: 450000, startingSavings: 120000, currency: 'USD' })).toBe(true);
    for (const change of [{ amount: 0 }, { amount: -500000 }, { amount: 5000.5 }, { income: 0 }, { income: -1 }, { startingSavings: -1 }, { name: '   ' }, { name: 'x'.repeat(81) }, { date: '2027-06' }, { date: 'June 2027' }, { currency: 'GBP' }, { amount: '500000' }])
      expect(accepts(savings.saveGoalFn, { ...goal, ...change })).toBe(false);
  });
  it('checks merchant corrections', () => {
    expect(accepts(savings.saveMerchantRuleFn, { merchant: 'loblaws', category: 'groceries' })).toBe(true);
    for (const input of [{ merchant: '', category: 'groceries' }, { merchant: 'x'.repeat(251), category: 'groceries' }, { merchant: 'loblaws', category: 'food' }, { merchant: 'loblaws' }])
      expect(accepts(savings.saveMerchantRuleFn, input)).toBe(false);
  });
  it('checks suggestion reviews', () => {
    const input = { quarterStart: '2026-07-01', currency: 'CAD', review };
    expect(accepts(savings.saveSuggestionReviewFn, input)).toBe(true);
    expect(accepts(savings.saveSuggestionReviewFn, { ...input, review: { suggestionId: 'x' } })).toBe(true);
    for (const change of [{ quarterStart: '2026-07' }, { currency: 'EUR' }, { review: { ...review, suggestionId: '' } }, { review: { ...review, target: -100 } }, { review: { ...review, actualPrice: 16.99 } }, { review: { ...review, dismissed: 'yes' } }])
      expect(accepts(savings.saveSuggestionReviewFn, { ...input, ...change })).toBe(false);
  });
  it('checks commitments and the goal sent with them', () => {
    const input = { commitment, selected: true, goal };
    expect(accepts(savings.setCommitmentFn, input)).toBe(true);
    expect(accepts(savings.setCommitmentFn, { ...input, commitment: { ...commitment, id: 'challenge:2026-10:coffee', metric: 'count', baseline: 12, target: 8, merchant: 'starbucks', strategy: 'reduce', confidence: 'exact', sample: false } })).toBe(true);
    for (const change of [{ difficulty: 'Extreme' }, { metric: 'visits' }, { startedMonth: '2026-10-01' }, { startedMonth: '2026-9' }, { baseline: -1 }, { target: -1 }, { savings: -1 }, { strategy: 'gamble' }, { confidence: 'guess' }, { title: 'x'.repeat(161) }, { description: 'x'.repeat(1001) }, { category: 'pets' }, { currency: 'MXN' }])
      expect(accepts(savings.setCommitmentFn, { ...input, commitment: { ...commitment, ...change } })).toBe(false);
    expect(accepts(savings.setCommitmentFn, { ...input, selected: 'true' })).toBe(false);
    expect(accepts(savings.setCommitmentFn, { ...input, goal: { ...goal, amount: -1 } })).toBe(false);
  });
});

describe('Removing transactions: input check', () => {
  const ok = (ids: unknown) => accepts(savings.deleteTransactionsFn, { ids });
  it('accepts one transaction or a whole upload of up to 5,000', () => {
    expect(ok([transaction.id])).toBe(true);
    expect(ok(Array.from({ length: 5000 }, (_, i) => `row-${i}`))).toBe(true);
  });
  it('rejects nothing, too many, blank or non-text ids', () => {
    expect(ok([])).toBe(false);
    expect(ok(Array.from({ length: 5001 }, (_, i) => `row-${i}`))).toBe(false);
    expect(ok([''])).toBe(false);
    expect(ok([42])).toBe(false);
    expect(ok(['x'.repeat(301)])).toBe(false);
    expect(ok(transaction.id)).toBe(false);
  });
});

describe('Monthly check-in: input check', () => {
  it('accepts a realistic check-in, including money taken out of savings', () => {
    expect(accepts(savings.saveScorecardFn, scorecard)).toBe(true);
    expect(accepts(savings.saveScorecardFn, { ...scorecard, saved: -15000, projected: null, results: [], sample: true })).toBe(true);
  });
  it('allows up to three commitments plus one challenge', () => {
    const result = scorecard.results[0]!;
    expect(accepts(savings.saveScorecardFn, { ...scorecard, results: Array.from({ length: 4 }, () => result) })).toBe(true);
    expect(accepts(savings.saveScorecardFn, { ...scorecard, results: Array.from({ length: 5 }, () => result) })).toBe(false);
  });
  it.each([
    ['a full date as the month', { month: '2026-09-01' }],
    ['a month name', { month: 'September 2026' }],
    ['fractional cents saved', { saved: 250.5 }],
    ['saved as text', { saved: '25000' }],
    ['a malformed finish date', { projected: '2027-06' }],
    ['an adjustment over 1,000 characters', { adjustment: 'x'.repeat(1001) }],
    ['an unknown result status', { results: [{ ...scorecard.results[0], status: 'done' }] }],
    ['a negative actual', { results: [{ ...scorecard.results[0], actual: -1 }] }],
    ['a bad goal', { goal: { ...goal, currency: 'EUR' } }],
  ])('rejects %s', (_, change) => {
    expect(accepts(savings.saveScorecardFn, { ...scorecard, ...change })).toBe(false);
  });
  // Input-check gap (low): the month pattern checks the shape only; "2026-13" passes here and the database refuses it with a generic error.
  it('rejects an impossible month', () => {
    expect(accepts(savings.saveScorecardFn, { ...scorecard, month: '2026-13' })).toBe(false);
  });
});

describe('Money profile and account deletion: input checks', () => {
  it('accepts a realistic profile and rejects extra fields, private details and oversized lists', () => {
    expect(accepts(savings.saveProfileFn, profile)).toBe(true);
    expect(accepts(savings.saveProfileFn, { homeArea: null, secondArea: null, trips: [], habits: [], answers: {}, roundedLocation: null })).toBe(true);
    for (const change of [
      { userId: 'user-b' },
      { homeArea: 'me@example.com' },
      { homeArea: '123 Main Street 90210' },
      { trips: Array.from({ length: 21 }, () => profile.trips[0]) },
      { trips: [{ ...profile.trips[0], start: '08/01/2026' }] },
      { trips: [{ ...profile.trips[0], purchases: 0 }] },
      { habits: Array.from({ length: 41 }, () => profile.habits[0]) },
      { habits: [{ ...profile.habits[0], kind: 'gambling' }] },
      { habits: [{ ...profile.habits[0], count: -1 }] },
      { answers: { householdSize: 13 } },
      { answers: { postalPrefix: 'M5V 2T6' } },
      { answers: { transport: 'bike' } },
      { answers: { reachableStores: Array.from({ length: 21 }, () => 'No Frills') } },
      { roundedLocation: { lat: 91, lon: -79.38 } },
      { roundedLocation: { lat: '43.65', lon: -79.38 } },
    ]) expect(accepts(savings.saveProfileFn, { ...profile, ...change })).toBe(false);
  });
  it('deletes an account only with the exact word DELETE', () => {
    expect(accepts(savings.deleteAccountFn, { confirmation: 'DELETE' })).toBe(true);
    for (const input of [{ confirmation: 'delete' }, { confirmation: 'DELETE ' }, {}, { confirmation: true }]) expect(accepts(savings.deleteAccountFn, input)).toBe(false);
  });
  it('takes no input at all for reading, exporting and clearing an account', () => {
    for (const fn of [savings.loadWorkspaceFn, savings.exportDataFn, savings.clearSamplesFn, savings.clearWorkspaceFn, savings.deleteProfileFn]) expect(recorded(fn).validator).toBeUndefined();
  });
});

describe('Quarterly report: input checks', () => {
  it('reads a saved report only for a first-of-quarter date and a known currency', () => {
    expect(accepts(narrative.loadNarrativeFn, { quarterStart: '2026-07-01', currency: 'CAD' })).toBe(true);
    for (const input of [{ quarterStart: '2026-07-15', currency: 'CAD' }, { quarterStart: '2026-07', currency: 'CAD' }, { quarterStart: '2026-07-01', currency: 'EUR' }, { quarterStart: '2026-07-01', currency: 'CAD', userId: 'user-b' }])
      expect(accepts(narrative.loadNarrativeFn, input)).toBe(false);
  });
  it('writes a report only with explicit consent and nothing extra', () => {
    expect(accepts(narrative.writeNarrativeFn, { input: quarterInput, consent: true, rewrite: false })).toBe(true);
    for (const input of [
      { input: quarterInput, consent: false, rewrite: false },
      { input: quarterInput, rewrite: false },
      { input: quarterInput, consent: true },
      { input: quarterInput, consent: true, rewrite: false, userId: 'user-b' },
      { input: { ...quarterInput, transactions: [transaction] }, consent: true, rewrite: false },
      { input: { ...quarterInput, quarter: { ...quarterInput.quarter, currency: 'EUR' } }, consent: true, rewrite: false },
      { input: { ...quarterInput, quarter: { ...quarterInput.quarter, first: '2026-7' } }, consent: true, rewrite: false },
      { input: { ...quarterInput, categoryTotals: [{ ...quarterInput.categoryTotals[0], totalCents: -1 }] }, consent: true, rewrite: false },
      { input: { ...quarterInput, categoryTotals: [{ ...quarterInput.categoryTotals[0], category: 'pets' }] }, consent: true, rewrite: false },
    ]) expect(accepts(narrative.writeNarrativeFn, input)).toBe(false);
  });
});

describe('Location lookups: input checks', () => {
  it('use the shared location and coordinate rules', () => {
    expect(recorded(location.findLocationFn).validator).toBe(locationQuerySchema);
    expect(recorded(location.areaFromCoordinatesFn).validator).toBe(coordinatesSchema);
    expect(accepts(location.findLocationFn, { query: 'Toronto', country: 'us' })).toBe(true);
    for (const input of [{ query: 43, country: 'ca' }, { query: 'Toronto', country: 'mx' }, { query: 'Toronto' }]) expect(accepts(location.findLocationFn, input)).toBe(false);
    expect(accepts(location.areaFromCoordinatesFn, { lat: '43.65', lon: -79.38 })).toBe(false);
  });
  it('search one known place type near a point in Canada or the US', () => {
    const point = { lat: 43.65, lon: -79.38 };
    for (const kind of ['groceries', 'gas', 'gym', 'coffee', 'pharmacy']) expect(accepts(location.nearbyPlacesFn, { ...point, kind })).toBe(true);
    for (const input of [{ ...point, kind: 'casino' }, point, { lat: 51.5, lon: -0.12, kind: 'gas' }, { ...point, kind: 'gas', radius: 50000 }])
      expect(accepts(location.nearbyPlacesFn, input)).toBe(false);
  });
});

describe('Account data stays behind sign-in', () => {
  const accountFns = [...serverFns(savings), ...serverFns(narrative)];
  it('finds every server function in the files that hold them', () => {
    const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**'], { query: '?raw', import: 'default', eager: true });
    const files = Object.entries(sources).filter(([, text]) => /\bcreateServerFn\s*\(/.test(text)).map(([file]) => file).sort();
    // A new file of server functions must be added to this test so its sign-in rule is checked too.
    expect(files).toEqual(['/src/lib/location.functions.ts', '/src/lib/narrative.functions.ts', '/src/lib/savings.functions.ts']);
    const declared = Object.values(sources).reduce((sum, text) => sum + (text.match(/\bcreateServerFn\s*\(/g)?.length ?? 0), 0);
    expect(accountFns.length + serverFns(location).length).toBe(declared);
    expect(accountFns.length).toBe(16);
  });
  it.each(accountFns)('%s requires a signed-in account first', (_, fn) => {
    expect(fn.middleware[0]).toBe(requireSupabaseAuth);
  });
  it('keeps map lookups public by design: they never touch the database', () => {
    const source = import.meta.glob<string>('/src/lib/location.functions.ts', { query: '?raw', import: 'default', eager: true });
    expect(Object.values(source)[0]).not.toMatch(/supabase|context\./i);
    for (const [, fn] of serverFns(location)) expect(fn.middleware).toEqual([]);
  });
});

/** A stand-in database client that records every query and answers with empty results. */
function recordingClient() {
  const queries: { table: string; calls: [string, unknown[]][] }[] = [];
  const answer = (calls: [string, unknown[]][]) => {
    const last = calls.at(-1)?.[0];
    if (last === 'single') return { data: { id: 'goal-1', updated_at: '2026-12-11T00:00:00Z' }, error: null };
    if (last === 'maybeSingle') return { data: null, error: null };
    return { data: [], error: null, count: 0 };
  };
  const from = (table: string) => {
    const query = { table, calls: [] as [string, unknown[]][] };
    queries.push(query);
    const chain: object = new Proxy({}, {
      get: (_, prop) => prop === 'then'
        ? (resolve: (value: unknown) => void) => resolve(answer(query.calls))
        : (...args: unknown[]) => { query.calls.push([String(prop), args]); return chain; },
    });
    return chain;
  };
  return { client: { from }, queries };
}

describe('Each account handler scopes every query to the signed-in account', () => {
  // Real two-account isolation also depends on the database's row-level security, which only a live test can prove.
  beforeEach(() => deleteUser.mockReset().mockResolvedValue({ error: null }));
  const inputs: Record<string, unknown> = {
    saveProfileFn: profile,
    saveTransactionsFn: { transactions: [{ ...transaction, user_id: 'user-b' }], sourceFormat: 'csv', user_id: 'user-b' },
    saveGoalFn: { ...goal, user_id: 'user-b' },
    saveMerchantRuleFn: { merchant: 'loblaws', category: 'groceries', user_id: 'user-b' },
    saveSuggestionReviewFn: { quarterStart: '2026-07-01', currency: 'CAD', review, user_id: 'user-b' },
    setCommitmentFn: { commitment, selected: true, goal, user_id: 'user-b' },
    saveScorecardFn: { ...scorecard, user_id: 'user-b' },
    deleteAccountFn: { confirmation: 'DELETE' },
    deleteTransactionsFn: { ids: [transaction.id], user_id: 'user-b' },
    loadNarrativeFn: { quarterStart: '2026-07-01', currency: 'CAD' },
    writeNarrativeFn: { input: quarterInput, consent: true, rewrite: true },
  };
  const scoped = (table: string, calls: [string, unknown[]][]) => {
    const writes = calls.filter(([name]) => name === 'insert' || name === 'upsert');
    if (writes.length) return writes.every(([, [rows]]) => [rows].flat().every(row => (row as { user_id?: string }).user_id === 'user-a'));
    const key = table === 'profiles' ? 'id' : 'user_id';
    return calls.some(([name, args]) => name === 'eq' && args[0] === key && args[1] === 'user-a');
  };
  it.each([...serverFns(savings), ...serverFns(narrative)])('%s', async (name, fn) => {
    const { client, queries } = recordingClient();
    const data = await runValidator(fn.validator, inputs[name]);
    await fn.handler({ data, context: { supabase: client, userId: 'user-a', claims: { sub: 'user-a', email: 'a@example.com' } } });
    for (const { table, calls } of queries) expect({ table, calls, scoped: scoped(table, calls) }).toMatchObject({ scoped: true });
    expect(JSON.stringify(queries)).not.toContain('user-b');
    if (name === 'deleteAccountFn') expect(deleteUser).toHaveBeenCalledWith('user-a');
    else expect(queries.length).toBeGreaterThan(0);
  });
});
