// Monthly check-in: one month compared with your usual, commitments, and confirmed savings.
// Pure and browser-safe; all money in integer cents.
import { addMonths, scoreCommitments, type Category, type Commitment, type Currency, type Goal, type Transaction } from './engine';

const monthOf = (t: Pick<Transaction, 'date'>) => t.date.slice(0, 7);
const inCurrency = (rows: Transaction[], currency: Currency) => rows.filter(t => (t.currency ?? 'USD') === currency);
const spendingRows = (rows: Transaction[]) => rows.filter(t => !t.excluded && t.amount < 0 && t.category !== 'income');

/** Months with any counted transaction in this currency, oldest first. */
export function statementMonths(transactions: Transaction[], currency: Currency): string[] {
  return [...new Set(inCurrency(transactions, currency).filter(t => !t.excluded).map(monthOf))].sort();
}

/** A statement usually covers whole months; the first month can start late and the latest can stop early. */
function partialMonths(transactions: Transaction[], currency: Currency): Set<string> {
  const rows = inCurrency(transactions, currency);
  const months = statementMonths(transactions, currency);
  const partial = new Set<string>();
  const first = months[0], last = months.at(-1);
  const days = (month: string) => rows.filter(t => monthOf(t) === month).map(t => Number(t.date.slice(8, 10)));
  if (first && Math.min(...days(first)) > 10) partial.add(first);
  if (last && Math.max(...days(last)) < 20) partial.add(last);
  return partial;
}

export interface CategoryChange { category: Category; thisMonth: number; usual: number | null; change: number | null }
export interface MonthComparison {
  month: string;
  currency: Currency;
  spending: number;
  usual: number | null;
  usualMonths: string[];
  partial: boolean;
  income: number;
  hasIncome: boolean;
  categories: CategoryChange[];
}

/** This month against the average of up to three earlier, complete statement months. */
export function compareMonth(transactions: Transaction[], currency: Currency, month: string): MonthComparison {
  const rows = inCurrency(transactions, currency);
  const partial = partialMonths(transactions, currency);
  const usualMonths = statementMonths(transactions, currency).filter(m => m < month && !partial.has(m)).slice(-3);
  const spentIn = (m: string, category?: Category) => spendingRows(rows).filter(t => monthOf(t) === m && (!category || t.category === category)).reduce((sum, t) => sum - t.amount, 0);
  const average = (category?: Category) => usualMonths.length ? Math.round(usualMonths.reduce((sum, m) => sum + spentIn(m, category), 0) / usualMonths.length) : null;
  const incomeRows = rows.filter(t => monthOf(t) === month && !t.excluded && t.amount > 0);
  const seen = new Set(spendingRows(rows).filter(t => monthOf(t) === month || usualMonths.includes(monthOf(t))).map(t => t.category));
  const categories = [...seen].map(category => {
    const thisMonth = spentIn(month, category);
    const usual = average(category);
    return { category, thisMonth, usual, change: usual === null ? null : thisMonth - usual };
  }).sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0) || b.thisMonth - a.thisMonth);
  return {
    month, currency,
    spending: spentIn(month),
    usual: average(),
    usualMonths,
    partial: partial.has(month),
    income: incomeRows.reduce((sum, t) => sum + t.amount, 0),
    hasIncome: incomeRows.length > 0,
    categories,
  };
}

/** Spending for up to `count` statement months ending at `endMonth`. */
export function monthlyTrend(transactions: Transaction[], currency: Currency, endMonth: string, count = 6) {
  const partial = partialMonths(transactions, currency);
  const rows = spendingRows(inCurrency(transactions, currency));
  return statementMonths(transactions, currency).filter(m => m <= endMonth).slice(-count)
    .map(month => ({ month, spending: rows.filter(t => monthOf(t) === month).reduce((sum, t) => sum - t.amount, 0), partial: partial.has(month) }));
}

/** Income minus spending, when income is known (statement deposits or the take-home amount on your goal). Null for card-only months. */
export function suggestedSaved(comparison: MonthComparison, goal: Goal): number | null {
  const income = goal.income ?? (comparison.hasIncome ? comparison.income : null);
  return income === null ? null : income - comparison.spending;
}

/** Commitments that had started by this month, scored on this month's transactions. */
export function checkInCommitments(transactions: Transaction[], commitments: Commitment[], goal: Goal, month: string) {
  const started = commitments.filter(c => (c.currency ?? 'USD') === goal.currency && c.startedMonth.slice(0, 7) <= month);
  return scoreCommitments(transactions, started, goal, month).results;
}

export function checkInAdjustment(results: { status: string }[]): string {
  if (!results.length) return 'Choose one or two suggestions from your Spending report to try next month.';
  if (results.some(r => r.status === 'missed')) return 'Pick one missed commitment and lower its target a little for next month. A smaller change you keep beats a big one you don’t.';
  return 'Keep the same targets next month and see if you can do it again.';
}

/** Progress from the amounts you confirmed at each check-in, never from estimates. */
export function goalProgress(goal: Goal, checkIns: { month: string; saved: number }[], month: string) {
  const confirmed = checkIns.filter(c => c.month.slice(0, 7) <= month).sort((a, b) => a.month.localeCompare(b.month));
  const saved = goal.startingSavings + confirmed.reduce((sum, c) => sum + c.saved, 0);
  const remaining = Math.max(0, goal.amount - saved);
  const percent = goal.amount > 0 ? Math.min(100, Math.max(0, Math.round(saved / goal.amount * 100))) : 0;
  const recent = confirmed.slice(-3);
  const pace = recent.length ? Math.round(recent.reduce((sum, c) => sum + c.saved, 0) / recent.length) : null;
  const projected = remaining === 0 ? month : pace !== null && pace > 0 ? addMonths(month, Math.ceil(remaining / pace)).slice(0, 7) : null;
  const onTrack = remaining === 0 ? true : pace === null ? null : projected !== null && projected <= goal.date.slice(0, 7);
  return { saved, remaining, percent, pace, projected, onTrack };
}

/** An all-day monthly calendar reminder (.ics). It holds no amounts, stores or account details. */
export function reminderIcs(dayOfMonth: number, now: Date, url: string): string {
  const day = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  const start = new Date(now.getFullYear(), now.getMonth() + (now.getDate() < day ? 0 : 1), day);
  const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pocketplan//Monthly check-in//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:pocketplan-check-in-${ymd(start)}@pocketplan`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(start)}`,
    `RRULE:FREQ=MONTHLY;BYMONTHDAY=${day}`,
    'SUMMARY:Pocketplan monthly check-in',
    'DESCRIPTION:Add last month’s statement and see how it went.',
    `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Pocketplan monthly check-in', 'TRIGGER:PT9H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
