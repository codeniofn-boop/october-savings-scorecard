import { describe, expect, it } from 'vitest';
import { displayMerchantName } from './merchant';
import type { Category, Commitment, Goal, Transaction } from './engine';
import { checkInAdjustment, checkInCommitments, compareMonth, goalProgress, goalWhatIf, monthAlerts, monthlyTrend, reminderIcs, statementMonths, suggestedSaved, upcomingBills } from './monthly';

let n = 0;
const tx = (date: string, merchant: string, amount: number, category: Category, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${++n}`, date, merchant, description: merchant.toUpperCase(), amount, currency: 'CAD', category, excluded: false, sample: false, ...extra });
const goal: Goal = { name: 'Emergency fund', amount: 500000, date: '2027-06-01', income: null, startingSavings: 100000, currency: 'CAD' };

// Four full months (Jun–Sep). Groceries rise in September; dining falls.
function history() {
  const rows: Transaction[] = [];
  for (const [month, groceries, dining] of [['2026-06', 40000, 20000], ['2026-07', 40000, 20000], ['2026-08', 40000, 20000], ['2026-09', 52000, 8000]] as const) {
    rows.push(tx(`${month}-01`, 'acme payroll', 300000, 'income'));
    rows.push(tx(`${month}-02`, 'oak rent', -150000, 'housing'));
    rows.push(tx(`${month}-10`, 'loblaws', -groceries, 'groceries'));
    rows.push(tx(`${month}-15`, 'doordash', -dining, 'dining'));
    rows.push(tx(`${month}-25`, 'transfer to savings', -50000, 'other', { excluded: true }));
  }
  return rows;
}

describe('Statement months', () => {
  it('lists months with spending or income in the chosen currency, oldest first', () => {
    const rows = [...history(), tx('2026-05-20', 'us store', -1000, 'shopping', { currency: 'USD' })];
    expect(statementMonths(rows, 'CAD')).toEqual(['2026-06', '2026-07', '2026-08', '2026-09']);
    expect(statementMonths(rows, 'USD')).toEqual(['2026-05']);
  });
});

describe('This month vs your usual', () => {
  it('compares with the average of up to three earlier months, in exact cents', () => {
    const c = compareMonth(history(), 'CAD', '2026-09');
    expect(c.spending).toBe(150000 + 52000 + 8000);
    expect(c.usual).toBe(150000 + 40000 + 20000);
    expect(c.usualMonths).toEqual(['2026-06', '2026-07', '2026-08']);
    expect(c.income).toBe(300000);
    expect(c.hasIncome).toBe(true);
  });
  it('leaves out excluded transfers', () => {
    expect(compareMonth(history(), 'CAD', '2026-09').spending).toBe(210000);
  });
  it('orders categories by the size of the change', () => {
    const c = compareMonth(history(), 'CAD', '2026-09');
    expect(c.categories.map(x => [x.category, x.thisMonth, x.usual, x.change])).toEqual([
      ['groceries', 52000, 40000, 12000],
      ['dining', 8000, 20000, -12000],
      ['housing', 150000, 150000, 0],
    ]);
  });
  it('has no usual for the first month', () => {
    const c = compareMonth(history(), 'CAD', '2026-06');
    expect(c.usual).toBeNull();
    expect(c.categories.every(x => x.usual === null && x.change === null)).toBe(true);
  });
  it('counts a category missing from earlier months as zero there', () => {
    const rows = [...history(), tx('2026-09-20', 'cinema', -3000, 'entertainment')];
    expect(compareMonth(rows, 'CAD', '2026-09').categories.find(x => x.category === 'entertainment')).toMatchObject({ thisMonth: 3000, usual: 0, change: 3000 });
  });
  it('marks a latest month that stops early as partial, and keeps a partial first month out of the usual', () => {
    const rows = history().filter(t => !(t.date.startsWith('2026-06') && t.date < '2026-06-12'));
    rows.push(tx('2026-10-03', 'loblaws', -9000, 'groceries'));
    const oct = compareMonth(rows, 'CAD', '2026-10');
    expect(oct.partial).toBe(true);
    expect(oct.usualMonths).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(compareMonth(rows, 'CAD', '2026-08').usualMonths).toEqual(['2026-07']);
  });
  it('notices a card-only month: spending but no income', () => {
    const rows = history().filter(t => !(t.date.startsWith('2026-09') && t.amount > 0));
    expect(compareMonth(rows, 'CAD', '2026-09').hasIncome).toBe(false);
  });
});

describe('Trend', () => {
  it('gives spending for up to six statement months ending at the chosen month', () => {
    expect(monthlyTrend(history(), 'CAD', '2026-08')).toEqual([
      { month: '2026-06', spending: 210000, partial: false },
      { month: '2026-07', spending: 210000, partial: false },
      { month: '2026-08', spending: 210000, partial: false },
    ]);
  });
});

describe('What you put aside', () => {
  it('suggests income minus spending when income is known', () => {
    expect(suggestedSaved(compareMonth(history(), 'CAD', '2026-09'), goal)).toBe(300000 - 210000);
  });
  it('uses the take-home income from your goal when you set one', () => {
    expect(suggestedSaved(compareMonth(history(), 'CAD', '2026-09'), { ...goal, income: 250000 })).toBe(40000);
  });
  it('suggests nothing for a card-only month', () => {
    const rows = history().filter(t => !(t.date.startsWith('2026-09') && t.amount > 0));
    expect(suggestedSaved(compareMonth(rows, 'CAD', '2026-09'), goal)).toBeNull();
  });
});

describe('Commitments for a month', () => {
  const commitment = (id: string, startedMonth: string): Commitment => ({ id, startedMonth, category: 'dining', merchant: 'doordash', title: 'Fewer DoorDash orders', description: '', baseline: 20000, target: 10000, savings: 10000, difficulty: 'Easy', metric: 'spend', currency: 'CAD' });
  it('scores only commitments that had started by that month', () => {
    const results = checkInCommitments(history(), [commitment('a', '2026-08'), commitment('b', '2026-10')], goal, '2026-09');
    expect(results.map(r => [r.id, r.actual, r.status])).toEqual([['a', 8000, 'met']]);
  });
  it('gives one plain next step', () => {
    expect(checkInAdjustment([])).toMatch(/choose/i);
    expect(checkInAdjustment([{ status: 'met' }, { status: 'missed' }])).toMatch(/lower/i);
    expect(checkInAdjustment([{ status: 'met' }])).toMatch(/keep/i);
  });
});

describe('Goal progress from confirmed amounts', () => {
  const checkIns = [{ month: '2026-07', saved: 60000 }, { month: '2026-08', saved: 40000 }, { month: '2026-09', saved: 50000 }];
  it('adds only what you confirmed, up to the chosen month', () => {
    const p = goalProgress(goal, checkIns, '2026-08');
    expect(p.saved).toBe(100000 + 60000 + 40000);
    expect(p.remaining).toBe(500000 - 200000);
    expect(p.percent).toBe(40);
  });
  it('projects the finish month from the last three confirmed months', () => {
    const p = goalProgress(goal, checkIns, '2026-09');
    expect(p.pace).toBe(50000);
    // 250,000 left at 50,000 a month = 5 more months after September.
    expect(p.projected).toBe('2027-02');
    expect(p.onTrack).toBe(true);
  });
  it('has no projection without a positive pace', () => {
    expect(goalProgress(goal, [{ month: '2026-09', saved: -1000 }], '2026-09')).toMatchObject({ pace: -1000, projected: null, onTrack: false });
    expect(goalProgress(goal, [], '2026-09')).toMatchObject({ saved: 100000, pace: null, projected: null, onTrack: null });
  });
  it('is done when the goal is reached', () => {
    expect(goalProgress({ ...goal, amount: 150000 }, checkIns, '2026-09')).toMatchObject({ remaining: 0, percent: 100, onTrack: true });
  });
});

describe('Calendar reminder', () => {
  it('makes a monthly all-day reminder without any personal or financial data', () => {
    const ics = reminderIcs(3, new Date(2026, 11, 10), 'https://poktplan.lovable.app/scorecard');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=3');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270103');
    expect(ics).toContain('SUMMARY:Pocketplan monthly check-in');
    expect(ics).toContain('URL:https://poktplan.lovable.app/scorecard');
    expect(ics).not.toMatch(/\$|\d+\.\d{2}/);
    expect(ics.split('\r\n').every(line => line.length <= 75)).toBe(true);
  });
});

describe('Worth a look', () => {
  it('flags a category well above your usual, but not a small rise', () => {
    const bigger = history().map(t => t.merchant === 'loblaws' && t.date.startsWith('2026-09') ? { ...t, amount: -54000 } : t);
    const alerts = monthAlerts(bigger, 'CAD', '2026-09');
    expect(alerts.map(a => a.kind)).toEqual(['category-up']);
    expect(alerts[0]).toMatchObject({ category: 'groceries', amount: 14000, usual: 40000 });
    expect(monthAlerts(history(), 'CAD', '2026-09')).toEqual([]); // exactly 30% is not "over 30%"
    const small = history().map(t => t.merchant === 'loblaws' && t.date.startsWith('2026-09') ? { ...t, amount: -44000 } : t);
    expect(monthAlerts(small, 'CAD', '2026-09')).toEqual([]);
  });
  it('flags bank fees, a price rise and a new subscription, most important first, at most three', () => {
    const rows = [...history(),
      ...['2026-06', '2026-07', '2026-08'].map(m => tx(`${m}-05`, 'netflix', -1549, 'subscriptions')),
      tx('2026-09-05', 'netflix', -1999, 'subscriptions'),
      tx('2026-09-09', 'crave', -1999, 'subscriptions'),
      tx('2026-09-30', 'monthly account fee', -1695, 'fees'),
    ];
    const alerts = monthAlerts(rows, 'CAD', '2026-09');
    expect(alerts.map(a => a.kind)).toEqual(['fee', 'price-up', 'new-charge']);
    expect(alerts.map(a => a.amount)).toEqual([1695, 1999, 1999]);
    expect(alerts[1]).toMatchObject({ merchant: 'netflix', previous: 1549 });
  });
  it('never treats payments to people as fees or bills', () => {
    const rows = [...history(), tx('2026-09-12', 'personal transfers', -2500, 'fees')];
    expect(monthAlerts(rows, 'CAD', '2026-09').some(a => a.kind === 'fee')).toBe(false);
  });
  it('says nothing about new charges in your first month', () => {
    expect(monthAlerts([tx('2026-06-09', 'crave', -1999, 'subscriptions')], 'CAD', '2026-06')).toEqual([]);
  });
});

describe('Coming up', () => {
  it('lists once-a-month charges for next month with an approximate day and the last amount', () => {
    const rows = [...history(), tx('2026-08-05', 'netflix', -1549, 'subscriptions'), tx('2026-09-06', 'netflix', -1999, 'subscriptions')];
    expect(upcomingBills(rows, 'CAD', '2026-09')).toEqual([
      { merchant: 'oak rent', category: 'housing', day: 2, amount: 150000, month: '2026-10' },
      { merchant: 'netflix', category: 'subscriptions', day: 6, amount: 1999, month: '2026-10' },
      { merchant: 'loblaws', category: 'groceries', day: 10, amount: 52000, month: '2026-10' },
      { merchant: 'doordash', category: 'dining', day: 15, amount: 8000, month: '2026-10' },
    ].filter(b => b.category === 'housing' || b.category === 'subscriptions'));
  });
  it('leaves out stores you visit several times a month, charges that stopped, and payments to people', () => {
    const rows = [
      tx('2026-08-03', 'tim hortons', -500, 'dining'), tx('2026-08-20', 'tim hortons', -600, 'dining'),
      tx('2026-09-03', 'tim hortons', -500, 'dining'), tx('2026-09-21', 'tim hortons', -700, 'dining'),
      tx('2026-07-05', 'spotify', -1199, 'subscriptions'), tx('2026-08-05', 'spotify', -1199, 'subscriptions'),
      tx('2026-08-01', 'personal transfers', -50000, 'other'), tx('2026-09-01', 'personal transfers', -50000, 'other'),
      tx('2026-09-30', 'hydro one', -9000, 'utilities'),
    ];
    expect(upcomingBills(rows, 'CAD', '2026-09')).toEqual([]);
  });
});

describe('Rent paid by e-Transfer', () => {
  it('shows up in Coming up bills as rent, while other e-Transfers stay out', () => {
    const rows = [
      tx('2026-08-01', 'personal transfers', -215000, 'housing'), tx('2026-09-01', 'personal transfers', -215000, 'housing'),
      tx('2026-08-12', 'personal transfers', -4000, 'other'), tx('2026-09-14', 'personal transfers', -2500, 'other'),
    ];
    expect(upcomingBills(rows, 'CAD', '2026-09')).toEqual([{ merchant: 'Rent (e-Transfer)', category: 'housing', day: 1, amount: 215000, month: '2026-10' }]);
    expect(displayMerchantName('Rent (e-Transfer)', 'housing')).toBe('Rent (e-Transfer)');
  });
});

describe('What if', () => {
  const checkIns = [{ month: '2026-09', saved: 50000 }];
  it('shows how much sooner an extra amount each month finishes the goal', () => {
    // 350,000 left: 7 months at 50,000; 5 months at 70,000.
    expect(goalWhatIf(goal, checkIns, '2026-09', 20000)).toEqual({ projected: '2027-02', monthsSooner: 2 });
  });
  it('gives a finish date when there was no pace before', () => {
    expect(goalWhatIf(goal, [], '2026-09', 50000)).toEqual({ projected: '2027-05', monthsSooner: null });
  });
});

import { biggestPurchases, goalHistory, nextStep } from './monthly';
describe('Your next step this month', () => {
  const today = new Date('2026-10-14T12:00:00Z');
  it('asks for a check-in on the latest finished month that has none', () => {
    expect(nextStep(['2026-08', '2026-09'], ['2026-08'], today)).toEqual({ kind: 'check-in', month: '2026-09' });
  });
  it('asks for the next statement once that month has ended', () => {
    expect(nextStep(['2026-08'], ['2026-08'], today)).toEqual({ kind: 'upload', month: '2026-09' });
    expect(nextStep(['2026-07', '2026-08'], ['2026-07', '2026-08'], new Date('2026-12-02T12:00:00Z'))).toEqual({ kind: 'upload', month: '2026-09' });
  });
  it('says you are up to date while the next month is still running', () => {
    expect(nextStep(['2026-08', '2026-09'], ['2026-08', '2026-09'], today)).toEqual({ kind: 'up-to-date', month: '2026-10', from: '2026-11-01' });
  });
  it('waits for the current month to end before asking for its check-in', () => {
    expect(nextStep(['2026-09', '2026-10'], ['2026-09'], today)).toEqual({ kind: 'up-to-date', month: '2026-10', from: '2026-11-01' });
  });
  it('has nothing to say without statements', () => {
    expect(nextStep([], [], today)).toBeNull();
  });
});

describe('Savings goal history', () => {
  it('lists each confirmed month with a running total that starts from what was already saved', () => {
    const rows = goalHistory(goal, [{ month: '2026-09', saved: 30000 }, { month: '2026-07', saved: 20000 }, { month: '2026-08', saved: -5000 }]);
    expect(rows).toEqual([
      { month: '2026-07', saved: 20000, total: 120000, percent: 24 },
      { month: '2026-08', saved: -5000, total: 115000, percent: 23 },
      { month: '2026-09', saved: 30000, total: 145000, percent: 29 },
    ]);
  });
  it('accepts a saved check-in month written as a full date', () => {
    expect(goalHistory(goal, [{ month: '2026-09-01', saved: 1000 }])[0]!.month).toBe('2026-09');
  });
  it('caps the percentage at 100 once the goal is reached', () => {
    expect(goalHistory(goal, [{ month: '2026-09', saved: 900000 }])[0]!.percent).toBe(100);
  });
});

describe('Biggest purchases of the month', () => {
  it('lists the largest spending first, leaving out transfers, income and other currencies', () => {
    const rows = [...history(), tx('2026-09-20', 'best buy', -89999, 'shopping'), tx('2026-09-21', 'target', -5000, 'shopping', { currency: 'USD' })];
    expect(biggestPurchases(rows, 'CAD', '2026-09', 3).map(t => [t.merchant, t.amount])).toEqual([['oak rent', -150000], ['best buy', -89999], ['loblaws', -52000]]);
  });
  it('can leave out fixed bills like rent', () => {
    expect(biggestPurchases(history(), 'CAD', '2026-09', 2, { skipFixed: true }).map(t => t.merchant)).toEqual(['loblaws', 'doordash']);
  });
});
