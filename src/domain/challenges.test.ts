import { describe, expect, it } from 'vitest';
import type { Category, Goal, Transaction } from './engine';
import { challengesCompleted, isChallenge, suggestChallenges } from './challenges';
import { checkInCommitments } from './monthly';

let n = 0;
const tx = (date: string, merchant: string, amount: number, category: Category): Transaction =>
  ({ id: `c${++n}`, date, merchant, description: merchant.toUpperCase(), amount, currency: 'CAD', category, excluded: false, sample: false });
const goal: Goal = { name: 'Emergency fund', amount: 500000, date: '2027-06-01', income: null, startingSavings: 0, currency: 'CAD' };

function months() {
  const rows: Transaction[] = [];
  for (const m of ['2026-06', '2026-07', '2026-08', '2026-09']) {
    rows.push(tx(`${m}-01`, 'acme payroll', 300000, 'income'), tx(`${m}-02`, 'oak rent', -150000, 'housing'));
    for (const d of ['05', '12', '19']) rows.push(tx(`${m}-${d}`, 'doordash', -3000, 'dining'));
    for (const d of ['03', '06', '09', '13', '16', '20', '23', '26']) rows.push(tx(`${m}-${d}`, 'tim hortons', -500, 'dining'));
    for (const d of ['07', '14', '21', '27']) rows.push(tx(`${m}-${d}`, 'personal transfers', -5000, 'other'));
    rows.push(tx(`${m}-15`, 'amazon', -2500, 'shopping'), tx(`${m}-28`, 'monthly account fee', -1695, 'fees'));
  }
  return rows;
}

describe('Challenge suggestions', () => {
  it('suggests up to three challenges for next month, one per kind of spending first, biggest saving first', () => {
    const list = suggestChallenges(months(), 'CAD', '2026-09');
    expect(list.map(c => [c.id, c.title, c.metric, c.target, c.savings, c.startedMonth])).toEqual([
      ['challenge:no-merchant:doordash:2026-10', 'No DoorDash for a month', 'count', 0, 9000, '2026-10'],
      ['challenge:category-cap:dining:2026-10', 'Keep Dining & delivery under $100', 'spend', 10000, 3000, '2026-10'],
      ['challenge:fee-free:fees:2026-10', 'A fee-free month', 'spend', 0, 1695, '2026-10'],
    ]);
    expect(list.every(isChallenge)).toBe(true);
  });
  it('turns a very frequent habit into "fewer times", not "none"', () => {
    const rows = months().filter(t => t.merchant !== 'doordash' && t.category !== 'fees');
    const tims = suggestChallenges(rows, 'CAD', '2026-09').find(c => c.merchant === 'tim hortons');
    expect(tims).toMatchObject({ title: 'Tim Hortons 4 times or fewer', metric: 'count', baseline: 8, target: 4, savings: 2000 });
  });
  it('never suggests a challenge about payments to people, and needs a full month of history', () => {
    expect(suggestChallenges(months(), 'CAD', '2026-09').some(c => c.merchant === 'personal transfers')).toBe(false);
    expect(suggestChallenges([], 'CAD', '2026-09')).toEqual([]);
  });
});

describe('Scoring a challenge', () => {
  it('counts only in its own month', () => {
    const [challenge] = suggestChallenges(months(), 'CAD', '2026-08');
    const rows = [...months(), tx('2026-10-04', 'loblaws', -5000, 'groceries')];
    expect(checkInCommitments(rows, [challenge!], goal, '2026-09').map(r => [r.id, r.actual, r.status])).toEqual([[challenge!.id, 3, 'missed']]);
    expect(checkInCommitments(rows, [challenge!], goal, '2026-10')).toEqual([]);
  });
  it('counts challenges completed across past check-ins', () => {
    const scorecards = [
      { results: [{ id: 'challenge:fee-free:fees:2026-08', status: 'met' }, { id: 'reduce:doordash', status: 'met' }] },
      { results: [{ id: 'challenge:no-merchant:doordash:2026-09', status: 'missed' }] },
      { results: [{ id: 'challenge:category-cap:dining:2026-10', status: 'met' }] },
    ];
    expect(challengesCompleted(scorecards)).toBe(2);
  });
});
