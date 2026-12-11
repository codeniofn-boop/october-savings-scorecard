// Statement coverage: which calendar months have enough statement history to average.
// One rule shared by the Spending report, Overview and Monthly check-in. Pure and browser-safe.
import type { Currency, Transaction } from './engine';

type Row = Pick<Transaction, 'date' | 'currency' | 'excluded'>;

/** A month is complete when its transactions start by the 10th, run to the 20th or later, and never leave more than 14 days in a row empty. */
export const coverageRules = { latestFirstDay: 10, earliestLastDay: 20, longestEmptyRun: 14 } as const;
/** With no complete month, a statement covering at least this many days (no gap over 14 days) is averaged by days instead (PP-024). */
export const dayEstimate = { minimumDays: 28, daysPerMonth: 30.44 } as const;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

export interface MonthCoverage {
  month: string;
  firstDay: number;
  lastDay: number;
  /** Longest run of days with no transaction between the first and last transaction of the month. */
  longestEmptyRun: number;
  complete: boolean;
}

const monthOf = (row: Pick<Transaction, 'date'>) => row.date.slice(0, 7);
const inCurrency = <T extends Row>(rows: T[], currency: Currency) => rows.filter(row => (row.currency ?? 'USD') === currency);
const shiftMonth = (month: string, by: number) => {
  const [year = 2026, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};

/**
 * Every month that has at least one counted transaction in this currency, oldest first.
 * Excluded rows (own-account transfers, card payments) are not counted as spending or income,
 * but they still prove the statement covers that day.
 */
export function monthCoverage(transactions: Row[], currency: Currency): MonthCoverage[] {
  const rows = inCurrency(transactions, currency);
  const months = [...new Set(rows.filter(row => !row.excluded).map(monthOf))].sort();
  return months.map(month => {
    const days = [...new Set(rows.filter(row => monthOf(row) === month).map(row => Number(row.date.slice(8, 10))))].sort((a, b) => a - b);
    const firstDay = days[0] ?? 0, lastDay = days.at(-1) ?? 0;
    const longestEmptyRun = days.slice(1).reduce((longest, day, index) => Math.max(longest, day - (days[index] ?? day) - 1), 0);
    const complete = firstDay <= coverageRules.latestFirstDay && lastDay >= coverageRules.earliestLastDay && longestEmptyRun <= coverageRules.longestEmptyRun;
    return { month, firstDay, lastDay, longestEmptyRun, complete };
  });
}

/** Months with statements that do not cover the whole month. */
export function incompleteMonths(transactions: Row[], currency: Currency): Set<string> {
  return new Set(monthCoverage(transactions, currency).filter(m => !m.complete).map(m => m.month));
}

/**
 * The month a three-month report ends on: the newest statement month, unless that month is
 * incomplete and one of the three months before it is complete. Then the report ends at the
 * latest of those complete months, so a few days of a new month cannot distort the averages.
 */
export function reportEndMonth(transactions: Row[], currency: Currency): string | null {
  const months = monthCoverage(transactions, currency);
  const newest = months.at(-1);
  if (!newest) return null;
  if (newest.complete) return newest.month;
  const earliest = shiftMonth(newest.month, -3);
  const earlier = months.filter(m => m.complete && m.month < newest.month && m.month >= earliest).at(-1);
  return earlier?.month ?? newest.month;
}

export interface ReportCoverage {
  /** The calendar months the report covers, oldest first. */
  windowMonths: string[];
  /** Window months whose statements cover the whole month. */
  completeMonths: string[];
  /** Window months with some transactions, but not the whole month. */
  incompleteMonths: string[];
  /** The months every monthly average is taken over: the complete months, or, when there are none, the months with any data. */
  basisMonths: string[];
  /** How many months every average divides by: the complete months, or days covered ÷ 30.44 when estimated from days. */
  monthEquivalent: number;
  /** Days of statements the averages are estimated from, when no calendar month is complete. Null otherwise. */
  estimatedFromDays: number | null;
  /** False when no month in the window is complete and the statements are too short or gappy to estimate from days. */
  reliable: boolean;
  /** Newer months left out of the report because their statements are not complete yet. */
  pendingMonths: string[];
  /** First and last transaction dates inside the window. */
  firstDate: string | null;
  lastDate: string | null;
}

export function reportCoverage(transactions: Row[], currency: Currency, windowMonths: string[]): ReportCoverage {
  const all = monthCoverage(transactions, currency);
  const inWindow = all.filter(m => windowMonths.includes(m.month));
  const completeMonths = inWindow.filter(m => m.complete).map(m => m.month);
  const incomplete = inWindow.filter(m => !m.complete).map(m => m.month);
  const last = windowMonths.at(-1) ?? '';
  const dates = inCurrency(transactions, currency).filter(row => windowMonths.includes(monthOf(row))).map(row => row.date).sort();
  // No full calendar month (e.g. a card statement from the 15th to the 14th): estimate from the days covered.
  let estimatedFromDays: number | null = null;
  if (!completeMonths.length && dates.length) {
    const days = [...new Set(dates.map(dayNumber))];
    const span = days.at(-1)! - days[0]! + 1;
    const longestGap = days.slice(1).reduce((longest, day, index) => Math.max(longest, day - days[index]! - 1), 0);
    if (span >= dayEstimate.minimumDays && longestGap <= coverageRules.longestEmptyRun) estimatedFromDays = span;
  }
  const basisMonths = completeMonths.length ? completeMonths : inWindow.map(m => m.month);
  return {
    windowMonths,
    completeMonths,
    incompleteMonths: incomplete,
    basisMonths,
    monthEquivalent: completeMonths.length || (estimatedFromDays ? estimatedFromDays / dayEstimate.daysPerMonth : Math.max(1, basisMonths.length)),
    estimatedFromDays,
    reliable: completeMonths.length > 0 || estimatedFromDays !== null,
    pendingMonths: all.filter(m => m.month > last).map(m => m.month),
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
  };
}

const monthLabel = (month: string) => new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' });
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const list = (items: string[]) => items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export interface CoverageNotice { tone: 'warning' | 'info'; text: string }

/** What to tell the reader about how the monthly averages were worked out. Null when all three months are complete. */
export function coverageNotice(coverage: ReportCoverage): CoverageNotice | null {
  if (!coverage.basisMonths.length) return null;
  if (coverage.estimatedFromDays) {
    const span = coverage.firstDate && coverage.lastDate ? ` (${dayLabel(coverage.firstDate)} to ${dayLabel(coverage.lastDate)})` : '';
    return { tone: 'info', text: `Your statements don’t line up with a calendar month${span}, so monthly figures are estimated from the ${coverage.estimatedFromDays} days they cover. Add your next statement for exact monthly averages.` };
  }
  if (!coverage.reliable) {
    const span = coverage.firstDate && coverage.lastDate ? ` (${dayLabel(coverage.firstDate)} to ${dayLabel(coverage.lastDate)})` : '';
    return { tone: 'warning', text: `Your statements don’t cover a full calendar month yet${span}. The monthly figures here only reflect those days, so they are likely lower than a real month and are not reliable averages. Add statements covering a whole month, from the 1st to the last day.` };
  }
  const parts: string[] = [];
  if (coverage.completeMonths.length < coverage.windowMonths.length) {
    parts.push(`Monthly averages use ${coverage.completeMonths.length === 1 ? 'the one complete month' : `the ${coverage.completeMonths.length} complete months`} in your statements: ${list(coverage.completeMonths.map(monthLabel))}.`);
    if (coverage.incompleteMonths.length) parts.push(`${list(coverage.incompleteMonths.map(monthLabel))} ${coverage.incompleteMonths.length === 1 ? 'is' : 'are'} only partly covered, so ${coverage.incompleteMonths.length === 1 ? 'it counts' : 'they count'} in totals but not in averages.`);
  }
  if (coverage.pendingMonths.length) parts.push(`${list(coverage.pendingMonths.map(monthLabel))} ${coverage.pendingMonths.length === 1 ? 'isn’t complete yet, so it' : 'aren’t complete yet, so they'} will join this report once your statements cover the whole month. ${coverage.pendingMonths.length === 1 ? 'It already shows' : 'They already show'} in Transactions and your monthly check-in.`);
  return parts.length ? { tone: 'info', text: parts.join(' ') } : null;
}
