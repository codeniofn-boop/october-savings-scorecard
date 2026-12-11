// Monthly check-in: one month compared with your usual, commitments, and confirmed savings.
// Pure and browser-safe; all money in integer cents.
import { addMonths, fixedCategories, monthsBetween, scoreCommitments, type Category, type Commitment, type Currency, type Goal, type Transaction, isIncome } from './engine';

import { incompleteMonths } from './coverage';

const monthOf = (t: Pick<Transaction, 'date'>) => t.date.slice(0, 7);
const inCurrency = (rows: Transaction[], currency: Currency) => rows.filter(t => (t.currency ?? 'USD') === currency);
const spendingRows = (rows: Transaction[]) => rows.filter(t => !t.excluded && t.amount < 0 && t.category !== 'income');

/** Months with any counted transaction in this currency, oldest first. */
export function statementMonths(transactions: Transaction[], currency: Currency): string[] {
  return [...new Set(inCurrency(transactions, currency).filter(t => !t.excluded).map(monthOf))].sort();
}

/** Months whose statements do not cover the whole month, by the same rule the Spending report uses (see coverage.ts). */
const partialMonths = (transactions: Transaction[], currency: Currency): Set<string> => incompleteMonths(transactions, currency);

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
  const incomeRows = rows.filter(t => monthOf(t) === month && !t.excluded && isIncome(t));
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
  // Challenges (id "challenge:…") last one month; commitments carry on from the month they start.
  const started = commitments.filter(c => (c.currency ?? 'USD') === goal.currency && (c.id.startsWith('challenge:') ? c.startedMonth.slice(0, 7) === month : c.startedMonth.slice(0, 7) <= month));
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

const personalTransfers = 'personal transfers';
const billCategories: Category[] = ['housing', 'utilities', 'subscriptions'];
// Rent paid by e-Transfer is a bill like any other; other payments to people are left out.
const rentByTransfer = 'Rent (e-Transfer)';
const chargesByMerchant = (rows: Transaction[]) => {
  const groups = new Map<string, Transaction[]>();
  for (const t of spendingRows(rows)) {
    const key = t.merchant !== personalTransfers ? t.merchant : t.category === 'housing' ? rentByTransfer : null;
    if (key) groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return groups;
};

export interface MonthAlert {
  kind: 'fee' | 'price-up' | 'new-charge' | 'category-up';
  amount: number;
  merchant?: string;
  category?: Category;
  previous?: number;
  usual?: number;
}

/** Up to three things in the month worth a look, most important first. Describes; never judges. */
export function monthAlerts(transactions: Transaction[], currency: Currency, month: string, limit = 3): MonthAlert[] {
  const rows = inCurrency(transactions, currency);
  const earlierMonths = statementMonths(transactions, currency).filter(m => m < month);
  const alerts: MonthAlert[] = [];
  const fees = spendingRows(rows).filter(t => monthOf(t) === month && t.category === 'fees' && t.merchant !== personalTransfers);
  if (fees.length) alerts.push({ kind: 'fee', amount: fees.reduce((sum, t) => sum - t.amount, 0) });
  if (earlierMonths.length) {
    for (const [merchant, charges] of chargesByMerchant(rows)) {
      const now = charges.filter(t => monthOf(t) === month);
      const before = charges.filter(t => monthOf(t) < month).sort((a, b) => a.date.localeCompare(b.date));
      const last = before.at(-1);
      if (now.length !== 1 || !now[0]) continue;
      const amount = -now[0].amount;
      const earlierByMonth = new Set(before.map(monthOf));
      if (last && billCategories.includes(now[0].category) && earlierByMonth.size === before.length && amount > -last.amount) alerts.push({ kind: 'price-up', merchant, category: now[0].category, amount, previous: -last.amount });
      else if (!before.length && now[0].category === 'subscriptions') alerts.push({ kind: 'new-charge', merchant, category: 'subscriptions', amount });
    }
  }
  for (const c of compareMonth(transactions, currency, month).categories) {
    if (c.usual === null || c.change === null || c.change < 2500) continue;
    if (c.usual > 0 && c.change / c.usual <= 0.3) continue;
    alerts.push({ kind: 'category-up', category: c.category, amount: c.change, usual: c.usual });
  }
  const order: MonthAlert['kind'][] = ['fee', 'price-up', 'new-charge', 'category-up'];
  return alerts.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.amount - a.amount).slice(0, limit);
}

/** Bills likely next month: housing, utilities and subscriptions charged once a month, seen in 2+ months including this one. */
export function upcomingBills(transactions: Transaction[], currency: Currency, month: string) {
  const next = addMonths(month, 1).slice(0, 7);
  const bills: { merchant: string; category: Category; day: number; amount: number; month: string }[] = [];
  for (const [merchant, all] of chargesByMerchant(inCurrency(transactions, currency))) {
    const charges = all.filter(t => monthOf(t) <= month).sort((a, b) => a.date.localeCompare(b.date));
    const months = new Set(charges.map(monthOf));
    const last = charges.at(-1);
    if (!last || !billCategories.includes(last.category) || months.size < 2 || months.size !== charges.length || monthOf(last) !== month) continue;
    bills.push({ merchant, category: last.category, day: Number(last.date.slice(8, 10)), amount: -last.amount, month: next });
  }
  return bills.sort((a, b) => a.day - b.day || b.amount - a.amount);
}

/** Finish month if you put aside `extra` more each month, and how many months sooner than now. */
export function goalWhatIf(goal: Goal, checkIns: { month: string; saved: number }[], month: string, extra: number) {
  const base = goalProgress(goal, checkIns, month);
  const pace = (base.pace ?? 0) + extra;
  if (base.remaining === 0 || pace <= 0) return { projected: null, monthsSooner: null };
  const projected = addMonths(month, Math.ceil(base.remaining / pace)).slice(0, 7);
  return { projected, monthsSooner: base.projected ? monthsBetween(projected, base.projected) - 1 : null };
}

const nextMonthOf = (month: string) => { const [y, m] = month.split('-').map(Number) as [number, number]; return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

export type NextStep = { kind: 'check-in'; month: string } | { kind: 'upload'; month: string } | { kind: 'up-to-date'; month: string; from: string };

/** The one thing to do next: check in on the latest finished month, add the next statement once that month has ended, or nothing yet. */
export function nextStep(months: string[], checkedIn: string[], today: Date): NextStep | null {
  if (!months.length) return null;
  const current = today.toISOString().slice(0, 7);
  const done = new Set(checkedIn.map(m => m.slice(0, 7)));
  const latestFinished = months.filter(m => m < current).at(-1);
  if (latestFinished && !done.has(latestFinished)) return { kind: 'check-in', month: latestFinished };
  const next = nextMonthOf(months.at(-1)!);
  if (next < current) return { kind: 'upload', month: next };
  return { kind: 'up-to-date', month: current, from: `${nextMonthOf(current)}-01` };
}

/** Each confirmed check-in, oldest first, with the running total toward the goal (starting from what was already saved). */
export function goalHistory(goal: Goal, checkIns: { month: string; saved: number }[]) {
  let total = goal.startingSavings;
  return [...checkIns].map(c => ({ month: c.month.slice(0, 7), saved: c.saved })).sort((a, b) => a.month.localeCompare(b.month)).map(c => {
    total += c.saved;
    const percent = goal.amount > 0 ? Math.min(100, Math.max(0, Math.round(total / goal.amount * 100))) : 0;
    return { ...c, total, percent };
  });
}

/** The month's largest purchases, biggest first; optionally without fixed bills such as rent. */
export function biggestPurchases(transactions: Transaction[], currency: Currency, month: string, count = 5, options: { skipFixed?: boolean } = {}) {
  return spendingRows(inCurrency(transactions, currency))
    .filter(t => monthOf(t) === month && !(options.skipFixed && fixedCategories.includes(t.category)))
    .sort((a, b) => a.amount - b.amount || b.date.localeCompare(a.date))
    .slice(0, count);
}
