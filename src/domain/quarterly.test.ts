import { describe, expect, it } from 'vitest';
import { parseCSV, scoreCommitments, type Category, type Currency, type Goal, type Transaction } from './engine';
import {
  applySuggestionReviews,
  availableCurrencies,
  buildQuarterlyReport,
  quarterForTransactions,
  rankSuggestions,
  strategies,
  suggestionToCommitment,
  type MerchantQuarterGroup,
} from './quarterly';

let sequence = 0;
function tx(date: string, merchant: string, amount: number, category: Category, currency: Currency = 'CAD'): Transaction {
  sequence += 1;
  return { id: `${currency}-${sequence}`, date, merchant: merchant.toLowerCase(), description: merchant, amount, category, currency, excluded: false, sample: false };
}

const cadGoal: Goal = { name: 'CAD buffer', amount: 100000, date: '2027-01-01', income: null, startingSavings: 0, currency: 'CAD' };
const usdGoal: Goal = { ...cadGoal, currency: 'USD' };

function fixture() {
  const rows: Transaction[] = [];
  for (const month of ['2026-01', '2026-02', '2026-03']) {
    rows.push(tx(`${month}-01`, 'Employer', 100000, 'income'));
    rows.push(tx(`${month}-03`, 'Oak Rent', -50000, 'housing'));
    rows.push(tx(`${month}-08`, 'Local Studio', -2000, 'other'));
    rows.push(tx(`${month}-12`, 'Bank fee', -500, 'fees'));
    rows.push(tx(`${month}-15`, 'Rogers', -10000, 'utilities'));
    rows.push(tx(`${month}-18`, 'Spotify', -999, 'subscriptions'));
    rows.push(tx(`${month}-02`, 'Loblaws', -10000, 'groceries'));
    rows.push(tx(`${month}-20`, 'Loblaws', -10000, 'groceries'));
    rows.push(tx(`${month}-04`, 'Starbucks', -1000, 'dining'));
    rows.push(tx(`${month}-21`, 'Starbucks', -1000, 'dining'));
  }
  rows.push(tx('2026-03-25', 'Spotify', -999, 'subscriptions'));
  rows.push(tx('2026-02-15', 'No Frills', -5000, 'groceries'));
  rows.push(tx('2026-01-05', 'Netflix', -1000, 'subscriptions'));
  rows.push(tx('2026-02-05', 'Netflix', -1000, 'subscriptions'));
  rows.push(tx('2026-03-05', 'Netflix', -1500, 'subscriptions'));
  rows.push(tx('2026-03-22', 'US Cafe', -9999, 'dining', 'USD'));
  rows.push(tx('2025-12-02', 'Loblaws', -10000, 'groceries'));
  rows.push(tx('2025-11-02', 'Loblaws', -10000, 'groceries'));
  rows.push(tx('2025-10-02', 'Loblaws', -10000, 'groceries'));
  rows.push(tx('2025-12-10', 'Previous Only Store', -2500, 'shopping'));
  return rows;
}

describe('Rolling currency-specific quarters', () => {
  it('uses the latest three calendar months and the preceding three for comparison', () => {
    const report = buildQuarterlyReport(fixture(), cadGoal);
    expect(report.quarter.months).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(report.previousQuarter.months).toEqual(['2025-10', '2025-11', '2025-12']);
    expect(report.comparison.merchants.find(g => g.merchant === 'loblaws')).toMatchObject({ current: 60000, previous: 30000, change: 30000, currentTrips: 6, previousTrips: 3 });
    expect(report.comparison.merchants.find(g => g.merchant === 'previous only store')).toMatchObject({ current: 0, previous: 2500, change: -2500, currentTrips: 0, previousTrips: 1 });
  });

  it('keeps CAD and USD transactions and totals separate', () => {
    const rows = fixture();
    const cad = buildQuarterlyReport(rows, cadGoal);
    const usd = buildQuarterlyReport(rows, usdGoal);
    expect(availableCurrencies(rows)).toEqual(['CAD', 'USD']);
    expect(cad.merchantGroups.every(group => group.currency === 'CAD')).toBe(true);
    expect(cad.merchantGroups.some(group => group.merchant === 'us cafe')).toBe(false);
    // One USD purchase in one month is not divided by three. No month is complete, so the figure is flagged.
    expect(usd.spending).toBe(9999);
    expect(usd.coverage.reliable).toBe(false);
    expect(usd.categoryGroups[0]?.total).toBe(9999);
    expect(usd.quarterSpending).toBe(9999);
    expect(usd.merchantGroups.map(group => group.merchant)).toEqual(['us cafe']);
  });

  it('parses C$ amounts and gives CAD transactions distinct fingerprints', () => {
    const cad = parseCSV('Date,Description,Amount\n2026-03-01,Loblaws,C$12.34', undefined, false, 'CAD').transactions[0]!;
    const usd = parseCSV('Date,Description,Amount\n2026-03-01,Loblaws,$12.34').transactions[0]!;
    expect(cad.amount).toBe(1234);
    expect(cad.currency).toBe('CAD');
    expect(cad.id).not.toBe(usd.id);
    expect(quarterForTransactions([cad], 'CAD').months).toEqual(['2026-01', '2026-02', '2026-03']);
  });
});

describe('Merchant groups and all eight strategies', () => {
  const report = buildQuarterlyReport(fixture(), cadGoal);
  const loblaws = report.merchantGroups.find(group => group.merchant === 'loblaws')!;
  const option = (strategy: string) => report.suggestions.find(s => s.groupKey === loblaws.key && s.strategy === strategy);

  it('calculates quarter total, monthly average, yearly pace, trips, and average per trip exactly', () => {
    expect(loblaws).toMatchObject({ total: 60000, monthlyAverage: 20000, yearlyPace: 240000, trips: 6, averagePerTrip: 10000, monthlyTrips: 2 });
    expect(loblaws.monthlyTotals).toEqual([20000, 20000, 20000]);
  });

  it('evaluates every strategy for every merchant group', () => {
    for (const group of report.merchantGroups) expect(group.evaluations.map(evaluation => evaluation.strategy)).toEqual(strategies);
  });

  it('uses exact transaction history for a one-trip reduction', () => {
    expect(option('reduce')).toMatchObject({ baseline: 2, target: 1, savings: 10000, monthlyLow: 10000, monthlyHigh: 10000, yearlySavings: 120000, confidence: 'exact' });
  });

  it('uses the Canadian estimate range and detects an existing cheaper alternative', () => {
    const noFrills = report.suggestions.find(s => s.groupKey === loblaws.key && s.strategy === 'switch-store' && s.alternative === 'No Frills');
    expect(noFrills).toMatchObject({ monthlyLow: 1000, monthlyHigh: 3000, savings: 2000, yearlyLow: 12000, yearlyHigh: 36000, confidence: 'estimate range', source: 'Canadian merchant table' });
    expect(noFrills?.alreadyUsingAlternative).toBe(true);
    expect(report.suggestions.find(s => s.groupKey === loblaws.key && s.alternative === 'FreshCo')?.alreadyUsingAlternative).toBe(false);
  });

  it('calculates loyalty as an estimated range rather than an exact price', () => {
    expect(option('loyalty')).toMatchObject({ monthlyLow: 200, monthlyHigh: 600, savings: 400, yearlySavings: 4800, confidence: 'estimate range' });
  });

  it('calculates plan switching, cancellation, and fee avoidance', () => {
    const rogers = report.suggestions.find(s => s.merchant === 'rogers' && s.strategy === 'switch-plan');
    const netflix = report.suggestions.find(s => s.merchant === 'netflix' && s.strategy === 'cancel');
    const fee = report.suggestions.find(s => s.category === 'fees' && s.strategy === 'avoid-fees');
    expect(rogers).toMatchObject({ monthlyLow: 1000, monthlyHigh: 3000, savings: 2000, confidence: 'estimate range' });
    expect(netflix).toMatchObject({ baseline: 1167, target: 0, savings: 1167, yearlySavings: 14004, confidence: 'exact' });
    expect(fee).toMatchObject({ title: 'Avoid another Bank fee', baseline: 500, target: 0, savings: 500, yearlySavings: 6000, confidence: 'exact' });
  });

  it('keeps only one identical one-trip saving per merchant', () => {
    const rows = fixture();
    rows.push(
      tx('2026-01-10', 'Loblaws', -10000, 'groceries'), tx('2026-01-11', 'Loblaws', -10000, 'groceries'),
      tx('2026-02-10', 'Loblaws', -10000, 'groceries'), tx('2026-02-11', 'Loblaws', -10000, 'groceries'),
      tx('2026-03-10', 'Loblaws', -10000, 'groceries'), tx('2026-03-11', 'Loblaws', -10000, 'groceries'),
    );
    const result = buildQuarterlyReport(rows, cadGoal);
    const tripOptions = result.suggestions.filter(s => s.merchant === 'loblaws' && ['reduce', 'timing-bulk'].includes(s.strategy));
    expect(tripOptions).toHaveLength(1);
    expect(tripOptions[0]).toMatchObject({ strategy: 'reduce', baseline: 4, target: 3, savings: 10000, yearlySavings: 120000, confidence: 'exact' });
    expect(result.merchantGroups.find(g => g.merchant === 'loblaws')?.evaluations.find(e => e.strategy === 'timing-bulk')?.suggestionId).toBeNull();
  });

  it('covers every spending dollar and explains categories without a suggestion', () => {
    expect(report.fullyCovered).toBe(true);
    expect(report.coverageTotal).toBe(report.categoryGroups.reduce((sum, group) => sum + group.total, 0));
    expect(report.quarterSpending).toBe(report.coverageTotal);
    expect(report.categoryCoverage.find(c => c.category === 'housing')?.reason).toBeTruthy();
    expect(report.categoryCoverage.find(c => c.category === 'other')?.suggestionIds).toEqual([]);
  });
});

describe('Flags, ranking, reviews, and monthly scoring', () => {
  const report = buildQuarterlyReport(fixture(), cadGoal);

  it('flags exact recurring increases, duplicates, and frequent small-purchase costs', () => {
    expect(report.findings.find(f => f.id === 'increase:netflix|subscriptions')).toMatchObject({ monthlyCost: 500, yearlyCost: 6000 });
    expect(report.findings.find(f => f.id === 'duplicate:spotify|subscriptions')).toMatchObject({ monthlyCost: 999, yearlyCost: 11988 });
    expect(report.findings.find(f => f.id === 'small:starbucks|dining')).toMatchObject({ monthlyCost: 2000, yearlyCost: 24000 });
  });

  it('calculates an after-payday spike above an even daily pace', () => {
    const rows: Transaction[] = [];
    for (const month of ['2026-01', '2026-02', '2026-03']) {
      rows.push(tx(`${month}-01`, 'Employer', 100000, 'income'));
      rows.push(tx(`${month}-01`, 'Coffee', -1000, 'dining'));
      rows.push(tx(`${month}-20`, 'Coffee', -1000, 'dining'));
    }
    const finding = buildQuarterlyReport(rows, cadGoal).findings.find(f => f.type === 'after-payday-spike');
    expect(finding).toMatchObject({ monthlyCost: 667, yearlyCost: 8004 });
  });

  it('ranks by savings divided by effort with deterministic tie-breaking', () => {
    const ranked = rankSuggestions(report.suggestions);
    expect(ranked[0]).toMatchObject({ merchant: 'loblaws', strategy: 'reduce', savings: 10000, rank: 1 });
    expect(ranked.slice(0, 4).map(s => s.id)).toEqual([
      'reduce:loblaws|groceries',
      'cancel:spotify|subscriptions',
      'cancel:netflix|subscriptions',
      'switch-plan:rogers|utilities:fido',
    ]);
  });

  it('applies an exact edited target and dismisses a suggestion', () => {
    const groups = report.merchantGroups as MerchantQuarterGroup[];
    const original = groups.find(g => g.merchant === 'loblaws')!.options.find(s => s.strategy === 'reduce')!;
    const edited = applySuggestionReviews(groups, [{ suggestionId: original.id, target: 0 }]).find(s => s.id === original.id)!;
    expect(edited).toMatchObject({ target: 0, savings: 20000, yearlySavings: 240000, confidence: 'exact' });
    expect(applySuggestionReviews(groups, [{ suggestionId: original.id, dismissed: true }]).some(s => s.id === original.id)).toBe(false);
  });

  it('replaces an estimate with a real entered price without calling it exact', () => {
    const groups = report.merchantGroups as MerchantQuarterGroup[];
    const original = groups.find(g => g.merchant === 'loblaws')!.options.find(s => s.strategy === 'switch-store')!;
    const edited = applySuggestionReviews(groups, [{ suggestionId: original.id, actualPrice: 7000 }]).find(s => s.id === original.id)!;
    expect(edited).toMatchObject({ savings: 6000, monthlyLow: 6000, monthlyHigh: 6000, yearlySavings: 72000, confidence: 'published price', source: 'your entered price' });
  });

  it('scores only the selected merchant and currency in the chosen month', () => {
    const suggestion = report.suggestions.find(s => s.merchant === 'loblaws' && s.strategy === 'reduce')!;
    const commitment = suggestionToCommitment(suggestion, '2026-04');
    const april = [tx('2026-04-02', 'Loblaws', -9000, 'groceries'), tx('2026-04-03', 'Starbucks', -1000, 'dining'), tx('2026-04-03', 'US Loblaws', -9000, 'groceries', 'USD')];
    const score = scoreCommitments(april, [commitment], cadGoal, '2026-04');
    expect(score.results).toHaveLength(1);
    expect(score.results[0]).toMatchObject({ actual: 1, target: 1, status: 'met' });
  });
});
import { merchantTableLabel } from './quarterly';
describe('Switch source label',()=>{
  it('names the table by statement currency',()=>{
    expect(merchantTableLabel('USD')).toBe('US merchant table');
    expect(merchantTableLabel('CAD')).toBe('Canadian merchant table');
  });
});

import { personalTransfer } from './merchant';
describe('Person-to-person payments in the report',()=>{
  it('counts them in spending but never suggests cutting them',()=>{
    const rows=fixture();
    for (const month of ['2026-01','2026-02','2026-03']) { rows.push({...tx(`${month}-09`,'x',-30000,'other'),merchant:personalTransfer}); rows.push({...tx(`${month}-19`,'x',-30000,'other'),merchant:personalTransfer}); }
    const report=buildQuarterlyReport(rows,cadGoal,[],'2026-03');
    const group=report.merchantGroups.find(g=>g.merchant===personalTransfer)!;
    expect(group.total).toBe(180000);
    expect(group.options).toEqual([]);
    expect(report.suggestions.some(s=>s.merchant===personalTransfer)).toBe(false);
  });
});

describe('Transit fares and passes', () => {
  it('never suggests "one fewer trip" for transit top-ups like PRESTO', async () => {
    const { buildQuarterlyReport } = await import('./quarterly');
    const { parseCSV } = await import('./engine');
    const lines = ['Date,Description,Amount'];
    for (const m of ['07', '08', '09']) {
      for (const d of ['02', '09', '16', '23']) lines.push(`2026-${m}-${d},PRESTO FARE/K3F7,-20.00`);
      for (const d of ['04', '11', '18']) lines.push(`2026-${m}-${d},UBER CANADA/UBERTRIP TORONTO ON,-24.00`);
      lines.push(`2026-${m}-01,PAYROLL NORTHWIND,2500.00`);
    }
    const { transactions } = parseCSV(lines.join('\n'), undefined, false, 'CAD');
    const report = buildQuarterlyReport(transactions, cadGoal);
    const titles = report.suggestions.map(s => s.title);
    expect(titles.some(t => /fewer trip to PRESTO/i.test(t))).toBe(false);
    expect(titles.some(t => /fewer trip to Uber/i.test(t))).toBe(true);
  });
});
