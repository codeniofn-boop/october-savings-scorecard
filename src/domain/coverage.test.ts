import { describe, expect, it } from 'vitest';
import { buildReport, excluded, parseCSV, savedCategory, type Category, type Currency, type Goal, type Transaction } from './engine';
import { coverageNotice, monthCoverage, reportCoverage, reportEndMonth } from './coverage';
import { buildQuarterlyReport, quarterForTransactions } from './quarterly';
import { compareMonth, monthlyTrend } from './monthly';
import { narrativeInput } from './narrative';

let n = 0;
const tx = (date: string, merchant: string, amount: number, category: Category, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `c${++n}`, date, merchant, description: merchant.toUpperCase(), amount, currency: 'CAD', category, excluded: false, sample: false, ...extra });
const goal: Goal = { name: 'Buffer', amount: 600000, date: '2027-09-01', income: null, startingSavings: 0, currency: 'CAD' };
const usdGoal: Goal = { ...goal, currency: 'USD' };

/** A whole month of statements: transactions from the 1st to the 28th. Income, then rent + groceries + four coffees. */
function fullMonth(month: string, income = 300000, groceries = 50000, currency: Currency = 'CAD'): Transaction[] {
  const extra = { currency };
  return [
    tx(`${month}-01`, 'acme payroll', income, 'income', extra),
    tx(`${month}-03`, 'oak rent', -120000, 'housing', extra),
    tx(`${month}-10`, 'loblaws', -groceries, 'groceries', extra),
    tx(`${month}-05`, 'starbucks', -1000, 'dining', extra),
    tx(`${month}-12`, 'starbucks', -1000, 'dining', extra),
    tx(`${month}-19`, 'starbucks', -1000, 'dining', extra),
    tx(`${month}-28`, 'starbucks', -1000, 'dining', extra),
  ];
}
const spent = (rows: Transaction[]) => rows.filter(t => !t.excluded && t.amount < 0).reduce((sum, t) => sum - t.amount, 0);
const FULL_SPEND = 120000 + 50000 + 4000;

describe('Which months count as complete', () => {
  it('needs transactions by the 10th, through the 20th, with no empty stretch longer than 14 days', () => {
    const month = (days: number[]) => monthCoverage(days.map(d => tx(`2026-09-${String(d).padStart(2, '0')}`, 'store', -1000, 'shopping')), 'CAD')[0]!;
    expect(month([1, 10, 20, 28]).complete).toBe(true);
    expect(month([10, 20]).complete).toBe(true);
    expect(month([11, 20, 28]).complete).toBe(false);
    expect(month([1, 10, 19]).complete).toBe(false);
    expect(month([5, 20]).longestEmptyRun).toBe(14);
    expect(month([5, 20]).complete).toBe(true);
    expect(month([5, 21]).complete).toBe(false);
  });
  it('treats missing days in the middle of a month as incomplete coverage', () => {
    const rows = [1, 3, 5, 8, 25, 27, 30].map(d => tx(`2026-09-${String(d).padStart(2, '0')}`, 'store', -1000, 'shopping'));
    expect(monthCoverage(rows, 'CAD')[0]).toMatchObject({ month: '2026-09', firstDay: 1, lastDay: 30, longestEmptyRun: 16, complete: false });
  });
  it('lets an excluded transfer prove the statement covers that day, without counting it as spending', () => {
    const rows = [tx('2026-09-02', 'loblaws', -5000, 'groceries'), tx('2026-09-14', 'loblaws', -5000, 'groceries'), tx('2026-09-26', 'transfer to savings', -40000, 'other', { excluded: true })];
    expect(monthCoverage(rows, 'CAD')[0]!.complete).toBe(true);
    const report = buildQuarterlyReport(rows, goal);
    expect(report.spending).toBe(10000);
    expect(report.quarterSpending).toBe(10000);
  });
  it('ignores months that hold only excluded rows', () => {
    expect(monthCoverage([tx('2026-09-05', 'transfer to savings', -40000, 'other', { excluded: true })], 'CAD')).toEqual([]);
  });
});

describe('One complete month (PP-003)', () => {
  const rows = fullMonth('2026-09');
  const report = buildQuarterlyReport(rows, goal);
  it('is not divided by three: income, spending and savings are the month itself', () => {
    expect(report.coverage).toMatchObject({ completeMonths: ['2026-09'], basisMonths: ['2026-09'], reliable: true });
    expect(report.months).toBe(1);
    expect(report.income).toBe(300000);
    expect(report.spending).toBe(FULL_SPEND);
    expect(report.leftover).toBe(300000 - FULL_SPEND);
  });
  it('uses the same single month for category, store, trip and plan figures', () => {
    expect(report.byCategory.find(c => c.category === 'groceries')).toMatchObject({ total: 50000, monthly: 50000 });
    expect(report.byCategory.find(c => c.category === 'dining')).toMatchObject({ total: 4000, monthly: 4000, count: 4, monthlyCount: 4 });
    expect(report.categoryCoverage.find(c => c.category === 'housing')).toMatchObject({ total: 120000, monthlyAverage: 120000 });
    const coffee = report.merchantGroups.find(g => g.merchant === 'starbucks')!;
    expect(coffee).toMatchObject({ total: 4000, monthlyAverage: 4000, yearlyPace: 48000, trips: 4, monthlyTrips: 4 });
    expect(report.suggestions.find(s => s.id === 'reduce:starbucks|dining')).toMatchObject({ baseline: 4, target: 3, savings: 1000 });
    expect(report.fixed + report.flexible).toBe(report.spending);
  });
  it('keeps the goal maths on the same basis', () => {
    expect(report.required).toBe(Math.ceil(600000 / 12));
    expect(report.gap).toBe(0);
    const withOverride = buildQuarterlyReport(rows, { ...goal, income: 250000 });
    expect(withOverride.income).toBe(250000);
    expect(withOverride.leftover).toBe(250000 - FULL_SPEND);
  });
  it('sends the AI summary the corrected monthly averages', () => {
    const input = narrativeInput(report, null, []);
    expect(input.categoryTotals.find(c => c.category === 'groceries')).toMatchObject({ totalCents: 50000, monthlyAverageCents: 50000 });
  });
  it('explains that one month was used', () => {
    expect(coverageNotice(report.coverage)).toMatchObject({ tone: 'info' });
    expect(coverageNotice(report.coverage)!.text).toContain('the one complete month in your statements: September');
  });
});

describe('Two complete months', () => {
  const rows = [...fullMonth('2026-08', 300000, 50000), ...fullMonth('2026-09', 320000, 70000)];
  const report = buildQuarterlyReport(rows, goal);
  it('averages over the two months, not three', () => {
    expect(report.coverage.completeMonths).toEqual(['2026-08', '2026-09']);
    expect(report.months).toBe(2);
    expect(report.income).toBe(310000);
    expect(report.spending).toBe(FULL_SPEND + 10000);
    expect(report.leftover).toBe(310000 - FULL_SPEND - 10000);
    expect(report.byCategory.find(c => c.category === 'groceries')).toMatchObject({ total: 120000, monthly: 60000 });
    expect(report.merchantGroups.find(g => g.merchant === 'loblaws')).toMatchObject({ total: 120000, monthlyAverage: 60000, monthlyTrips: 1 });
  });
  it('keeps the actual quarter total', () => {
    expect(report.quarterSpending).toBe(spent(rows));
    expect(report.coverageTotal).toBe(spent(rows));
  });
});

describe('Three complete months', () => {
  const rows = [...fullMonth('2026-07'), ...fullMonth('2026-08'), ...fullMonth('2026-09', 330000, 80000)];
  const report = buildQuarterlyReport(rows, goal);
  it('averages over three, as before', () => {
    expect(report.months).toBe(3);
    expect(report.income).toBe(310000);
    expect(report.spending).toBe(Math.round(spent(rows) / 3));
    expect(report.byCategory.find(c => c.category === 'groceries')).toMatchObject({ total: 180000, monthly: 60000 });
    expect(coverageNotice(report.coverage)).toBeNull();
  });
});

describe('An incomplete newest month (PP-004)', () => {
  const full = [...fullMonth('2026-07'), ...fullMonth('2026-08'), ...fullMonth('2026-09')];
  const october = tx('2026-10-02', 'starbucks', -1000, 'dining');
  const rows = [...full, october];
  const report = buildQuarterlyReport(rows, goal);
  it('does not move the report window or change the averages', () => {
    expect(reportEndMonth(rows, 'CAD')).toBe('2026-09');
    expect(report.quarter).toMatchObject({ first: '2026-07', last: '2026-09' });
    const before = buildQuarterlyReport(full, goal);
    expect(report.income).toBe(300000);
    expect(report.spending).toBe(FULL_SPEND);
    expect({ income: report.income, spending: report.spending, leftover: report.leftover, byCategory: report.byCategory }).toEqual({ income: before.income, spending: before.spending, leftover: before.leftover, byCategory: before.byCategory });
  });
  it('says the new month is waiting, and keeps its transactions for the check-in', () => {
    expect(report.coverage.pendingMonths).toEqual(['2026-10']);
    expect(coverageNotice(report.coverage)!.text).toContain('October isn’t complete yet');
    expect(rows).toContain(october);
    expect(compareMonth(rows, 'CAD', '2026-10')).toMatchObject({ spending: 1000, partial: true, usualMonths: ['2026-07', '2026-08', '2026-09'] });
  });
  it('steps back only as far as the three months before it', () => {
    const gapRows = [...fullMonth('2026-05'), tx('2026-10-02', 'starbucks', -1000, 'dining')];
    expect(reportEndMonth(gapRows, 'CAD')).toBe('2026-10');
    expect(buildQuarterlyReport(gapRows, goal).coverage.reliable).toBe(false);
    const skipped = [...fullMonth('2026-08'), tx('2026-10-02', 'starbucks', -1000, 'dining')];
    expect(reportEndMonth(skipped, 'CAD')).toBe('2026-08');
  });
  it('includes the month once it is complete', () => {
    const later = [...full, ...fullMonth('2026-10', 360000)];
    const next = buildQuarterlyReport(later, goal);
    expect(next.quarter).toMatchObject({ first: '2026-08', last: '2026-10' });
    expect(next.income).toBe(320000);
  });
});

describe('An incomplete historical month', () => {
  it('leaves a first month that starts late out of the averages but keeps it in totals', () => {
    const july = [tx('2026-07-18', 'loblaws', -20000, 'groceries'), tx('2026-07-25', 'starbucks', -1000, 'dining')];
    const rows = [...july, ...fullMonth('2026-08'), ...fullMonth('2026-09')];
    const report = buildQuarterlyReport(rows, goal);
    expect(report.coverage).toMatchObject({ completeMonths: ['2026-08', '2026-09'], incompleteMonths: ['2026-07'], reliable: true });
    expect(report.income).toBe(300000);
    expect(report.spending).toBe(FULL_SPEND);
    expect(report.quarterSpending).toBe(2 * FULL_SPEND + 21000);
    expect(report.byCategory.find(c => c.category === 'groceries')).toMatchObject({ total: 120000, monthly: 50000 });
    expect(report.merchantGroups.find(g => g.merchant === 'loblaws')).toMatchObject({ total: 120000, monthlyAverage: 50000, trips: 3 });
    expect(coverageNotice(report.coverage)!.text).toContain('July is only partly covered, so it counts in totals but not in averages');
  });
  it('leaves a partly covered middle month out of the averages', () => {
    const august = [tx('2026-08-12', 'loblaws', -9000, 'groceries'), tx('2026-08-16', 'starbucks', -1000, 'dining')];
    const rows = [...fullMonth('2026-07'), ...august, ...fullMonth('2026-09', 340000)];
    const report = buildQuarterlyReport(rows, goal);
    expect(report.coverage.completeMonths).toEqual(['2026-07', '2026-09']);
    expect(report.income).toBe(320000);
    expect(report.spending).toBe(FULL_SPEND);
    expect(report.quarterSpending).toBe(2 * FULL_SPEND + 10000);
  });
  it('gives the monthly check-in the same answer about which months are partial', () => {
    const august = [tx('2026-08-12', 'loblaws', -9000, 'groceries')];
    const rows = [...fullMonth('2026-07'), ...august, ...fullMonth('2026-09'), ...fullMonth('2026-10')];
    expect(compareMonth(rows, 'CAD', '2026-10').usualMonths).toEqual(['2026-07', '2026-09']);
    expect(monthlyTrend(rows, 'CAD', '2026-10').map(m => [m.month, m.partial])).toEqual([['2026-07', false], ['2026-08', true], ['2026-09', false], ['2026-10', false]]);
  });
});

describe('Not enough statement coverage', () => {
  it('flags a single week instead of presenting it as a monthly average', () => {
    const rows = [tx('2026-09-12', 'loblaws', -9000, 'groceries'), tx('2026-09-18', 'starbucks', -1000, 'dining')];
    const report = buildQuarterlyReport(rows, goal);
    expect(report.coverage).toMatchObject({ completeMonths: [], basisMonths: ['2026-09'], reliable: false, firstDate: '2026-09-12', lastDate: '2026-09-18' });
    expect(report.spending).toBe(10000);
    expect(report.quarterSpending).toBe(10000);
    const notice = coverageNotice(report.coverage)!;
    expect(notice.tone).toBe('warning');
    expect(notice.text).toContain('don’t cover a full calendar month yet (Sep 12 to Sep 18)');
    expect(notice.text).toContain('not reliable averages');
  });
  it('averages a mid-month to mid-month statement by the days it covers (PP-024)', () => {
    const rows = [tx('2026-11-15', 'loblaws', -9000, 'groceries'), tx('2026-11-28', 'starbucks', -1000, 'dining'), tx('2026-12-03', 'loblaws', -9000, 'groceries'), tx('2026-12-14', 'starbucks', -1000, 'dining')];
    const report = buildQuarterlyReport(rows, goal);
    expect(report.coverage).toMatchObject({ reliable: true, estimatedFromDays: 30, basisMonths: ['2026-11', '2026-12'] });
    // 30 days of statements → $200.00 spent → about $202.93 in an average month (30.44 days).
    expect(report.spending).toBe(20293);
    expect(report.quarterSpending).toBe(20000);
    expect(report.merchantGroups.find(g => g.merchant === 'loblaws')?.monthlyAverage).toBe(18264);
    const notice = coverageNotice(report.coverage)!;
    expect(notice.tone).toBe('info');
    expect(notice.text).toContain('estimated from the 30 days');
  });
  it('keeps the warning when a statement covers under 28 days, or has a long gap', () => {
    const short = reportCoverage([tx('2026-11-15', 'loblaws', -9000, 'groceries'), tx('2026-12-05', 'loblaws', -9000, 'groceries')], 'CAD', ['2026-10', '2026-11', '2026-12']);
    expect(short).toMatchObject({ reliable: false, estimatedFromDays: null });
    const gappy = reportCoverage([tx('2026-11-15', 'loblaws', -9000, 'groceries'), tx('2026-11-16', 'a', -100, 'dining'), tx('2026-12-14', 'loblaws', -9000, 'groceries')], 'CAD', ['2026-10', '2026-11', '2026-12']);
    expect(gappy).toMatchObject({ reliable: false, estimatedFromDays: null });
    expect(coverageNotice(gappy)!.tone).toBe('warning');
  });
  it('never uses day estimates once a full calendar month exists', () => {
    const rows = [...fullMonth('2026-09'), tx('2026-10-15', 'loblaws', -9000, 'groceries'), tx('2026-11-14', 'loblaws', -9000, 'groceries')];
    expect(reportCoverage(rows, 'CAD', ['2026-09', '2026-10', '2026-11'])).toMatchObject({ estimatedFromDays: null, completeMonths: ['2026-09'], monthEquivalent: 1 });
  });
  it('says nothing when there are no transactions at all', () => {
    expect(coverageNotice(reportCoverage([], 'CAD', ['2026-07', '2026-08', '2026-09']))).toBeNull();
  });
});

describe('Income, refunds and transfers use the same months', () => {
  it('averages refunds and deposits over the complete months only, and never counts excluded transfers', () => {
    const rows = [
      ...fullMonth('2026-08'), ...fullMonth('2026-09'),
      tx('2026-09-15', 'refund', 8000, 'income'),
      tx('2026-09-17', 'transfer to savings', -40000, 'other', { excluded: true }),
      tx('2026-09-18', 'personal transfers', -6000, 'other'),
      tx('2026-10-01', 'acme payroll', 300000, 'income'),
    ];
    const report = buildQuarterlyReport(rows, goal);
    expect(report.quarter.last).toBe('2026-09');
    expect(report.income).toBe(Math.round((600000 + 8000) / 2));
    expect(report.spending).toBe(Math.round((2 * FULL_SPEND + 6000) / 2));
    expect(report.leftover).toBe(report.income - report.spending);
    expect(report.quarterSpending).toBe(2 * FULL_SPEND + 6000);
  });
});

describe('CAD and USD are assessed separately', () => {
  const rows = [...fullMonth('2026-07'), ...fullMonth('2026-08'), ...fullMonth('2026-09'), ...fullMonth('2026-09', 200000, 30000, 'USD'), tx('2026-10-03', 'us cafe', -500, 'dining', { currency: 'USD' })];
  it('gives each currency its own complete months and divisor', () => {
    const cad = buildQuarterlyReport(rows, goal), usd = buildQuarterlyReport(rows, usdGoal);
    expect(cad.months).toBe(3);
    expect(cad.income).toBe(300000);
    expect(cad.spending).toBe(FULL_SPEND);
    expect(cad.coverage.pendingMonths).toEqual([]);
    expect(usd.months).toBe(1);
    expect(usd.quarter.last).toBe('2026-09');
    expect(usd.income).toBe(200000);
    expect(usd.spending).toBe(120000 + 30000 + 4000);
    expect(usd.coverage.pendingMonths).toEqual(['2026-10']);
    expect(usd.merchantGroups.every(g => g.currency === 'USD')).toBe(true);
  });
  it('matches the base report used by scoring for both currencies', () => {
    expect(buildReport(rows, goal).income).toBe(300000);
    expect(buildReport(rows.filter(t => t.date < '2026-10'), usdGoal).income).toBe(200000);
  });
});

describe('Existing saved transaction data', () => {
  // Rows as the workspace loader returns them: fingerprint ids, database order not guaranteed,
  // category and excluded re-checked from the description, sample flags kept.
  const csv = ['Date,Description,Amount', '2026-09-01,ACME PAYROLL,3000.00', '2026-09-03,OAK STREET RENT,-1200.00', '2026-09-10,LOBLAWS 1234,-500.00', '2026-09-20,TIM HORTONS 55,-300.00', '2026-09-27,TRANSFER TO SAVINGS,-400.00'].join('\n');
  const parsed = parseCSV(csv, undefined, false, 'CAD').transactions;
  const saved: Transaction[] = [...parsed].reverse().map(t => ({ id: t.id, date: t.date, merchant: t.merchant, description: t.description, amount: Number(String(t.amount)), currency: 'CAD', category: savedCategory(t.description, t.amount, t.category), excluded: excluded(t.description), sample: false }));
  it('gives saved rows the same corrected figures as a fresh upload', () => {
    const fresh = buildQuarterlyReport(parsed, goal), loaded = buildQuarterlyReport(saved, goal);
    expect(loaded.income).toBe(300000);
    expect(loaded.spending).toBe(200000);
    expect({ income: loaded.income, spending: loaded.spending, quarterSpending: loaded.quarterSpending, coverage: loaded.coverage }).toEqual({ income: fresh.income, spending: fresh.spending, quarterSpending: fresh.quarterSpending, coverage: fresh.coverage });
  });
  it('never changes or drops the transactions it is given', () => {
    const snapshot = JSON.stringify(saved);
    buildQuarterlyReport(saved, goal);
    buildReport(saved, goal);
    expect(JSON.stringify(saved)).toBe(snapshot);
    expect(saved).toHaveLength(5);
  });
  it('keeps the report key for saved reviews and reports stable while a new month fills in', () => {
    const before = quarterForTransactions(saved, 'CAD');
    const after = quarterForTransactions([...saved, tx('2026-10-02', 'tim hortons', -300, 'dining')], 'CAD');
    expect(after.first).toBe(before.first);
  });
});
