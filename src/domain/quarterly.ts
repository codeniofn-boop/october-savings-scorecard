import { displayMerchantName, mergeTruncatedMerchants, personalTransfer } from './merchant';
import { afterPaydaySpending } from './payday';
import { reportCoverage, reportEndMonth } from './coverage';
import {
  addMonths,
  buildReport,
  categories,
  categoryLabels,
  money,
  type Category,
  type Commitment,
  type Confidence,
  type Currency,
  type Strategy,
  type Goal,
  type Transaction,
} from './engine';

export const strategies: Strategy[] = ['cancel', 'reduce', 'switch-store', 'switch-plan', 'negotiate', 'loyalty', 'avoid-fees', 'timing-bulk'];
export type { Confidence, Strategy } from './engine';
export type Effort = 'Easy' | 'Moderate' | 'Hard';

export const strategyLabels: Record<Strategy, string> = {
  cancel: 'Cancel',
  reduce: 'Reduce',
  'switch-store': 'Switch store',
  'switch-plan': 'Cheaper plan',
  negotiate: 'Shop around',
  loyalty: 'Rewards',
  'avoid-fees': 'Avoid fees',
  'timing-bulk': 'Buy in bulk',
};

export interface SavingsRange {
  low: number;
  high: number;
}

export interface Quarter {
  currency: Currency;
  first: string;
  last: string;
  months: string[];
}

export interface SpendingGroup {
  key: string;
  kind: 'merchant' | 'category';
  merchant: string;
  name: string;
  category: Category;
  currency: Currency;
  total: number;
  monthlyAverage: number;
  yearlyPace: number;
  trips: number;
  averagePerTrip: number;
  monthlyTrips: number;
  monthlyTotals: number[];
  transactions: Transaction[];
}

export interface QuarterSuggestion {
  id: string;
  groupKey: string;
  merchant: string;
  name: string;
  category: Category;
  title: string;
  description: string;
  baseline: number;
  target: number;
  savings: number;
  monthlyLow: number;
  monthlyHigh: number;
  yearlySavings: number;
  yearlyLow: number;
  yearlyHigh: number;
  difficulty: Effort;
  metric: 'count' | 'spend';
  strategy: Strategy;
  confidence: Confidence;
  currency: Currency;
  alternative?: string;
  averagePerTrip: number;
  source: 'transactions' | 'Canadian merchant table' | 'US merchant table' | 'your entered price';
  alreadyUsingAlternative?: boolean;
  rank?: number;
}

export interface StrategyEvaluation {
  strategy: Strategy;
  suggestionId: string | null;
  reason: string;
}

export interface MerchantQuarterGroup extends SpendingGroup {
  kind: 'merchant';
  evaluations: StrategyEvaluation[];
  options: QuarterSuggestion[];
}

export interface SuggestionReview {
  suggestionId: string;
  dismissed?: boolean;
  target?: number;
  actualPrice?: number;
}

export interface SpendingFinding {
  id: string;
  type: 'price-increase' | 'duplicate-subscription' | 'after-payday-spike' | 'frequent-small-purchases';
  title: string;
  description: string;
  monthlyCost: number;
  yearlyCost: number;
  merchant?: string;
  category?: Category;
}

export interface CategoryCoverage {
  category: Category;
  name: string;
  total: number;
  monthlyAverage: number;
  suggestionIds: string[];
  reason: string | null;
}

export interface QuarterComparison {
  quarter: Quarter;
  spending: number;
  spendingChange: number;
  categories: Array<{ category: Category; current: number; previous: number; change: number }>;
  merchants: Array<{ key: string; merchant: string; name: string; current: number; previous: number; change: number; currentTrips: number; previousTrips: number }>;
}

interface MerchantBenchmark {
  key: string;
  aliases: string[];
  family: string;
  category: Category;
  cheaper?: boolean;
  plan?: boolean;
  alternatives?: Array<{ name: string; savingsPercent: [number, number] }>;
  loyalty?: { name: string; savingsPercent: [number, number] };
}

// Ranges are deliberately rough planning estimates, not claimed prices or live offers.
/** When the typical savings ranges below were last reviewed. Shown next to every estimate; update it when you refresh the table. */
export const estimatesReviewed = 'as of Dec 2026';
export const canadianMerchants: MerchantBenchmark[] = [
  { key: 'loblaws', aliases: ['loblaws', 'real canadian superstore'], family: 'grocery', category: 'groceries', alternatives: [{ name: 'No Frills', savingsPercent: [5, 15] }, { name: 'FreshCo', savingsPercent: [5, 15] }], loyalty: { name: 'PC Optimum', savingsPercent: [1, 3] } },
  { key: 'no-frills', aliases: ['no frills'], family: 'grocery', category: 'groceries', cheaper: true, loyalty: { name: 'PC Optimum', savingsPercent: [1, 3] } },
  { key: 'freshco', aliases: ['freshco'], family: 'grocery', category: 'groceries', cheaper: true, loyalty: { name: 'Scene+', savingsPercent: [1, 3] } },
  { key: 'sobeys', aliases: ['sobeys'], family: 'grocery', category: 'groceries', alternatives: [{ name: 'FreshCo', savingsPercent: [5, 15] }], loyalty: { name: 'Scene+', savingsPercent: [1, 3] } },
  { key: 'metro', aliases: ['metro'], family: 'grocery', category: 'groceries', alternatives: [{ name: 'Food Basics', savingsPercent: [5, 15] }], loyalty: { name: 'moi rewards', savingsPercent: [1, 3] } },
  { key: 'food-basics', aliases: ['food basics'], family: 'grocery', category: 'groceries', cheaper: true },
  { key: 'costco-gas', aliases: ['costco gas', 'costco'], family: 'fuel', category: 'transport', cheaper: true },
  { key: 'starbucks', aliases: ['starbucks'], family: 'coffee', category: 'dining', alternatives: [{ name: 'Tim Hortons', savingsPercent: [10, 30] }, { name: 'coffee at home', savingsPercent: [50, 80] }], loyalty: { name: 'Starbucks Rewards', savingsPercent: [1, 5] } },
  { key: 'tim-hortons', aliases: ['tim hortons'], family: 'coffee', category: 'dining', cheaper: true, loyalty: { name: 'Tims Rewards', savingsPercent: [1, 5] } },
  { key: 'rogers', aliases: ['rogers'], family: 'mobile', category: 'utilities', plan: true, alternatives: [{ name: 'Fido', savingsPercent: [10, 30] }, { name: 'Public Mobile', savingsPercent: [10, 30] }] },
  { key: 'bell', aliases: ['bell mobility', 'bell canada'], family: 'mobile', category: 'utilities', plan: true, alternatives: [{ name: 'Virgin Plus', savingsPercent: [10, 30] }, { name: 'Public Mobile', savingsPercent: [10, 30] }] },
  { key: 'telus', aliases: ['telus'], family: 'mobile', category: 'utilities', plan: true, alternatives: [{ name: 'Koodo', savingsPercent: [10, 30] }, { name: 'Public Mobile', savingsPercent: [10, 30] }] },
  { key: 'fido', aliases: ['fido'], family: 'mobile', category: 'utilities', cheaper: true, plan: true },
  { key: 'koodo', aliases: ['koodo'], family: 'mobile', category: 'utilities', cheaper: true, plan: true },
  { key: 'public-mobile', aliases: ['public mobile'], family: 'mobile', category: 'utilities', cheaper: true, plan: true },
  { key: 'virgin-plus', aliases: ['virgin plus'], family: 'mobile', category: 'utilities', cheaper: true, plan: true },
  { key: 'uber', aliases: ['uber'], family: 'local-transport', category: 'transport', alternatives: [{ name: 'transit', savingsPercent: [40, 80] }] },
  { key: 'lyft', aliases: ['lyft'], family: 'local-transport', category: 'transport', alternatives: [{ name: 'transit', savingsPercent: [40, 80] }] },
  { key: 'transit', aliases: ['ttc', 'go transit', 'presto', 'translink', 'stm'], family: 'local-transport', category: 'transport', cheaper: true },
];

export function availableCurrencies(transactions: Transaction[]): Currency[] {
  const found = new Set(transactions.map(t => t.currency ?? 'USD'));
  return (['CAD', 'USD'] as Currency[]).filter(currency => found.has(currency));
}

export const merchantTableLabel = (currency: Currency) => currency === 'USD' ? 'US merchant table' as const : 'Canadian merchant table' as const;
export function quarterForTransactions(transactions: Transaction[], currency: Currency, endMonth?: string): Quarter {
  // Ends at the newest statement month, or at the latest complete month when the newest is only partly covered.
  const last = endMonth ?? reportEndMonth(transactions, currency) ?? '2026-09';
  const first = addMonths(last, -2).slice(0, 7);
  return { currency, first, last, months: [0, 1, 2].map(offset => addMonths(first, offset).slice(0, 7)) };
}

export function previousQuarter(quarter: Quarter): Quarter {
  const last = addMonths(quarter.first, -1).slice(0, 7);
  const first = addMonths(last, -2).slice(0, 7);
  return { currency: quarter.currency, first, last, months: [0, 1, 2].map(offset => addMonths(first, offset).slice(0, 7)) };
}

function inQuarter(transaction: Transaction, quarter: Quarter) {
  const month = transaction.date.slice(0, 7);
  return (transaction.currency ?? 'USD') === quarter.currency && month >= quarter.first && month <= quarter.last;
}

function spendingRows(transactions: Transaction[], quarter: Quarter) {
  return transactions.filter(t => inQuarter(t, quarter) && !t.excluded && t.amount < 0);
}

const merchantLabel = (t: Transaction) => t.merchant ? displayMerchantName(t.merchant, t.category) : t.description;
/** Totals and trips keep every transaction in the quarter; monthly averages use only `basisMonths` (the complete statement months). */
function summarizeGroups(rows: Transaction[], quarter: Quarter, kind: 'merchant' | 'category', basisMonths: string[], monthEquivalent = Math.max(1, basisMonths.length)): SpendingGroup[] {
  const divisor = monthEquivalent;
  const groups = new Map<string, Transaction[]>();
  for (const transaction of rows) {
    const key = kind === 'merchant' ? `${transaction.merchant}|${transaction.category}` : transaction.category;
    groups.set(key, [...(groups.get(key) ?? []), transaction]);
  }
  return [...groups.entries()].map(([key, transactions]) => {
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const latest = sorted.at(-1)!;
    const total = sorted.reduce((sum, t) => sum - t.amount, 0);
    const basisRows = sorted.filter(t => basisMonths.includes(t.date.slice(0, 7)));
    const monthlyAverage = Math.round(basisRows.reduce((sum, t) => sum - t.amount, 0) / divisor);
    return {
      key,
      kind,
      merchant: kind === 'merchant' ? latest.merchant : '',
      name: kind === 'merchant' ? merchantLabel(latest) : categoryLabels[latest.category],
      category: latest.category,
      currency: quarter.currency,
      total,
      monthlyAverage,
      yearlyPace: monthlyAverage * 12,
      trips: sorted.length,
      averagePerTrip: Math.round(total / sorted.length),
      monthlyTrips: basisRows.length / divisor,
      monthlyTotals: quarter.months.map(month => sorted.filter(t => t.date.startsWith(month)).reduce((sum, t) => sum - t.amount, 0)),
      transactions: sorted,
    };
  }).sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

function benchmarkFor(group: SpendingGroup) {
  return canadianMerchants.find(entry => entry.category === group.category && entry.aliases.some(alias => group.merchant === alias || group.merchant.includes(alias)));
}

function cheaperAlternativeIsUsed(group: SpendingGroup, alternative: string, groups: SpendingGroup[]) {
  const benchmark = benchmarkFor(group);
  if (!benchmark) return false;
  return groups.some(other => {
    const otherBenchmark = benchmarkFor(other);
    const alternativeName = alternative.toLowerCase();
    const matchesAlternative = otherBenchmark?.aliases.some(alias => alias === alternativeName) || other.merchant.includes(alternativeName);
    return other.key !== group.key && otherBenchmark?.family === benchmark.family && otherBenchmark.cheaper && matchesAlternative;
  });
}

function suggestionBase(group: SpendingGroup, strategy: Strategy, title: string, description: string, difficulty: Effort): Omit<QuarterSuggestion, 'baseline' | 'target' | 'savings' | 'monthlyLow' | 'monthlyHigh' | 'yearlySavings' | 'yearlyLow' | 'yearlyHigh' | 'metric' | 'confidence' | 'source'> {
  return { id: `${strategy}:${group.key}`, groupKey: group.key, merchant: group.merchant, name: group.name, category: group.category, title, description, difficulty, strategy, currency: group.currency, averagePerTrip: group.averagePerTrip };
}

function withSavings(base: Omit<QuarterSuggestion, 'baseline' | 'target' | 'savings' | 'monthlyLow' | 'monthlyHigh' | 'yearlySavings' | 'yearlyLow' | 'yearlyHigh' | 'metric' | 'confidence' | 'source'>, values: Pick<QuarterSuggestion, 'baseline' | 'target' | 'metric' | 'confidence' | 'source'>, range: SavingsRange): QuarterSuggestion {
  const savings = Math.round((range.low + range.high) / 2);
  const target = values.metric === 'spend' ? Math.max(0, values.baseline - savings) : values.target;
  return { ...base, ...values, target, savings, monthlyLow: range.low, monthlyHigh: range.high, yearlySavings: savings * 12, yearlyLow: range.low * 12, yearlyHigh: range.high * 12 };
}

function evaluateGroup(group: SpendingGroup, allGroups: SpendingGroup[]): { suggestions: QuarterSuggestion[]; evaluations: StrategyEvaluation[] } {
  // Payments to people (rent, splitting a bill) aren't a store to cut back at or switch from.
  if (group.transactions.length && group.transactions.every(t => t.merchant === personalTransfer)) return { suggestions: [], evaluations: strategies.map(strategy => ({ strategy, suggestionId: null, reason: 'Payments to people, such as rent or splitting a bill, are counted in your spending but never suggested as a cut.' })) };
  const suggestions: QuarterSuggestion[] = [];
  const add = (strategy: Strategy, suggestion: QuarterSuggestion) => suggestions.push({ ...suggestion, strategy });
  const monthlyTrips = Math.round(group.monthlyTrips);
  const oneFewerTrip = monthlyTrips > 0 ? group.averagePerTrip : 0;
  const recurringMonths = group.transactions.filter(t => t.category === 'subscriptions').reduce((set, t) => set.add(t.date.slice(0, 7)), new Set<string>()).size;
  const benchmark = benchmarkFor(group);

  if (group.category === 'subscriptions' && recurringMonths >= 2) {
    add('cancel', withSavings(suggestionBase(group, 'cancel', `Cancel ${group.name}`, `Cancelling this recurring charge would free up ${money(group.monthlyAverage, group.currency)} a month, based on your statement amounts.`, 'Easy'), { baseline: group.monthlyAverage, target: 0, metric: 'spend', confidence: 'exact', source: 'transactions' }, { low: group.monthlyAverage, high: group.monthlyAverage }));
  }
  // Transit top-ups and passes (PRESTO, Compass, OPUS…) aren't trips to cut: loading a card covers many rides.
  const transitFare = group.category === 'transport' && /\b(presto|compass|opus|ttc|go transit|translink|stm|oc transpo|transit|fare|metropass)\b/i.test(`${group.name} ${group.merchant}`);
  const hasTripReduction = ['dining', 'shopping', 'entertainment', 'travel', 'transport', 'groceries'].includes(group.category) && monthlyTrips >= 2 && !transitFare;
  if (hasTripReduction) {
    add('reduce', withSavings(suggestionBase(group, 'reduce', `One fewer trip to ${group.name}`, `Go from ${monthlyTrips} to ${monthlyTrips - 1} purchases in a typical month. Savings use your own average purchase.`, monthlyTrips >= 6 ? 'Easy' : 'Moderate'), { baseline: monthlyTrips, target: monthlyTrips - 1, metric: 'count', confidence: 'exact', source: 'transactions' }, { low: oneFewerTrip, high: oneFewerTrip }));
  }
  if (benchmark?.alternatives?.length) {
    for (const alternative of benchmark.alternatives) {
      const strategy: Strategy = benchmark.plan ? 'switch-plan' : 'switch-store';
      const alreadyUsed = cheaperAlternativeIsUsed(group, alternative.name, allGroups);
      const description = alreadyUsed
        ? `You already shop at ${alternative.name} — shift more of your trips there. The range is an estimate, not a quoted price.`
        : `A typical estimated range for switching to ${alternative.name}; no exact alternative price is assumed.`;
      const option = withSavings({ ...suggestionBase(group, strategy, alreadyUsed ? `Shift more trips to ${alternative.name}` : `Try ${alternative.name}`, description, 'Moderate'), alternative: alternative.name, alreadyUsingAlternative: alreadyUsed }, { baseline: group.monthlyAverage, target: 0, metric: 'spend', confidence: 'estimate range', source: merchantTableLabel(group.currency) }, { low: Math.round(group.monthlyAverage * alternative.savingsPercent[0] / 100), high: Math.round(group.monthlyAverage * alternative.savingsPercent[1] / 100) });
      add(strategy, { ...option, id: `${option.id}:${alternative.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` });
    }
  }
  if (benchmark?.loyalty) {
    const loyalty = benchmark.loyalty;
    add('loyalty', withSavings(suggestionBase(group, 'loyalty', `Check ${loyalty.name}`, `If you already use this program, the estimated range shows what rewards or cashback could be worth. It is not a guaranteed return.`, 'Easy'), { baseline: group.monthlyAverage, target: 0, metric: 'spend', confidence: 'estimate range', source: merchantTableLabel(group.currency) }, { low: Math.round(group.monthlyAverage * loyalty.savingsPercent[0] / 100), high: Math.round(group.monthlyAverage * loyalty.savingsPercent[1] / 100) }));
  }
  if (group.category === 'fees') {
    add('avoid-fees', withSavings(suggestionBase(group, 'avoid-fees', `Avoid another ${group.name}`, `Avoiding these charges would save the average amount actually recorded in your statements.`, 'Easy'), { baseline: group.monthlyAverage, target: 0, metric: 'spend', confidence: 'exact', source: 'transactions' }, { low: group.monthlyAverage, high: group.monthlyAverage }));
  }
  const hasCombineTripTarget = ['groceries', 'shopping', 'dining'].includes(group.category) && monthlyTrips >= 4;

  const reasons: Record<Strategy, string> = {
    cancel: group.category === 'subscriptions' ? 'Not flagged as recurring in at least two months.' : 'No safe basis to assume this entire category can be cancelled.',
    reduce: monthlyTrips < 2 ? 'At least two purchases a month are needed for a repeatable trip-reduction target.' : 'No realistic trip-reduction rule for this category.',
    'switch-store': benchmark?.cheaper ? 'This is already a lower-cost alternative in the built-in table.' : 'No built-in Canadian alternative matches this merchant.',
    'switch-plan': benchmark?.cheaper ? 'This is already a lower-cost plan alternative in the built-in table.' : 'No verified lower plan or tier is available without a real quote.',
    negotiate: ['subscriptions', 'utilities'].includes(group.category) ? 'A real quote is needed before claiming a negotiation saving.' : 'No repeatable negotiation saving can be calculated from these transactions.',
    loyalty: 'No built-in loyalty or cashback estimate matches this merchant.',
    'avoid-fees': group.category === 'fees' ? 'No fee spending was recorded.' : 'No fee charge is recorded for this merchant.',
    'timing-bulk': hasCombineTripTarget && hasTripReduction ? 'This is the same one-trip saving as Reduce, so only the Reduce option is listed to avoid double-counting.' : monthlyTrips < 4 ? 'At least four purchases a month are needed for a combine-trips target.' : 'No realistic timing or bulk rule for this category.',
  };
  const evaluations = strategies.map(strategy => {
    const matches = suggestions.filter(s => s.strategy === strategy);
    return { strategy, suggestionId: matches[0]?.id ?? null, reason: matches.length ? `${matches.length} option${matches.length === 1 ? '' : 's'} calculated.` : reasons[strategy] };
  });
  return { suggestions, evaluations };
}

const effortWeight: Record<Effort, number> = { Easy: 1, Moderate: 2, Hard: 3 };
const confidenceWeight: Record<Confidence, number> = { exact: 3, 'published price': 2, 'estimate range': 1 };

export function rankSuggestions(suggestions: QuarterSuggestion[]): QuarterSuggestion[] {
  return [...suggestions].sort((a, b) => {
    const scoreA = a.savings / effortWeight[a.difficulty];
    const scoreB = b.savings / effortWeight[b.difficulty];
    return scoreB - scoreA || confidenceWeight[b.confidence] - confidenceWeight[a.confidence] || b.savings - a.savings || a.id.localeCompare(b.id);
  }).map((suggestion, index) => ({ ...suggestion, rank: index + 1 }));
}

export function applySuggestionReviews(groups: MerchantQuarterGroup[], reviews: SuggestionReview[]): QuarterSuggestion[] {
  const reviewMap = new Map(reviews.map(review => [review.suggestionId, review]));
  const all = groups.flatMap(group => group.options);
  return all.flatMap(suggestion => {
    const review = reviewMap.get(suggestion.id);
    if (review?.dismissed) return [];
    if (!review) return [suggestion];
    let updated = { ...suggestion };
    if (review.target !== undefined) {
      updated.target = Math.max(0, Math.round(review.target));
      if (suggestion.confidence === 'exact') {
        const monthly = suggestion.metric === 'count'
          ? Math.max(0, suggestion.baseline - updated.target) * suggestion.averagePerTrip
          : Math.max(0, suggestion.baseline - updated.target);
        updated = { ...updated, savings: monthly, monthlyLow: monthly, monthlyHigh: monthly, yearlySavings: monthly * 12, yearlyLow: monthly * 12, yearlyHigh: monthly * 12 };
      }
    }
    if (review.actualPrice !== undefined && suggestion.alternative) {
      const monthly = Math.round(Math.max(0, suggestion.averagePerTrip - Math.round(review.actualPrice)) * (groups.find(g => g.key === suggestion.groupKey)?.monthlyTrips ?? 0));
      updated = {
        ...updated,
        savings: monthly,
        monthlyLow: monthly,
        monthlyHigh: monthly,
        yearlySavings: monthly * 12,
        yearlyLow: monthly * 12,
        yearlyHigh: monthly * 12,
        target: Math.max(0, updated.baseline - monthly),
        confidence: 'published price',
        source: 'your entered price',
        description: `${suggestion.description} Savings now use your entered ${money(Math.round(review.actualPrice), suggestion.currency)} price and your own purchase history.`,
      };
    }
    return [updated];
  });
}

function finding(id: string, type: SpendingFinding['type'], title: string, description: string, monthlyCost: number, extra: Partial<SpendingFinding> = {}): SpendingFinding {
  return { id, type, title, description, monthlyCost, yearlyCost: monthlyCost * 12, ...extra };
}

/** After-payday spending over the averaged months only, one unbroken run of months at a time so skipped months add no empty days. */
function paydayOverMonths(rows: Transaction[], months: string[]) {
  const runs: string[][] = [];
  for (const month of [...months].sort()) {
    const run = runs.at(-1);
    if (run && addMonths(run.at(-1)!, 1).slice(0, 7) === month) run.push(month); else runs.push([month]);
  }
  let windowSpending = 0, excess = 0, found = false;
  for (const run of runs) {
    const result = afterPaydaySpending(rows.filter(t => run.includes(t.date.slice(0, 7))), run[0]!, run.at(-1)!);
    if (!result) continue;
    found = true; windowSpending += result.windowSpending; excess += result.excess;
  }
  return found ? { windowSpending, excess } : null;
}

function buildFindings(rows: Transaction[], groups: SpendingGroup[], quarter: Quarter, basisMonths: string[], monthEquivalent = Math.max(1, basisMonths.length)): SpendingFinding[] {
  const findings: SpendingFinding[] = [];
  const divisor = monthEquivalent;
  for (const group of groups) {
    const sorted = group.transactions;
    const months = new Set(sorted.map(t => t.date.slice(0, 7)));
    const first = sorted[0]!;
    const last = sorted.at(-1)!;
    if (group.category === 'subscriptions' && months.size >= 2 && last.amount < first.amount) {
      const monthlyCost = Math.abs(last.amount) - Math.abs(first.amount);
      findings.push(finding(`increase:${group.key}`, 'price-increase', `${group.name} increased`, `The recurring charge rose from ${money(-first.amount, quarter.currency)} to ${money(-last.amount, quarter.currency)}.`, monthlyCost, { merchant: group.merchant, category: group.category }));
    }
    if (group.category === 'subscriptions') {
      const months = [...new Set(sorted.map(t => t.date.slice(0, 7)))].sort().reverse();
      for (const month of months) {
        const monthRows = sorted.filter(t => t.date.startsWith(month));
        let duplicateCost = 0;
        for (let index = 1; index < monthRows.length; index++) {
          const transaction = monthRows[index]!;
          if (monthRows.slice(0, index).some(earlier => earlier.amount === transaction.amount && earlier.date !== transaction.date)) duplicateCost -= transaction.amount;
        }
        if (duplicateCost > 0) {
          findings.push(finding(`duplicate:${group.key}`, 'duplicate-subscription', `Possible duplicate ${group.name} charge`, `Identical charges on different dates in ${month} include ${money(duplicateCost, quarter.currency)} after the first charge.`, duplicateCost, { merchant: group.merchant, category: group.category }));
          break;
        }
      }
    }
    const small = sorted.filter(t => -t.amount < 1500);
    if (small.length >= 6) {
      const monthlyCost = Math.round(small.filter(t => basisMonths.includes(t.date.slice(0, 7))).reduce((sum, t) => sum - t.amount, 0) / divisor);
      findings.push(finding(`small:${group.key}`, 'frequent-small-purchases', `${small.length} small purchases at ${group.name}`, `Purchases under ${money(1500, quarter.currency)} average ${money(monthlyCost, quarter.currency)} a month. This is the cost of the pattern, not a required cut.`, monthlyCost, { merchant: group.merchant, category: group.category }));
    }
  }

  const payday = paydayOverMonths(rows, basisMonths);
  if (payday && payday.excess > 0) findings.push(finding('after-payday-spike', 'after-payday-spike', 'Spending rises after payday', `${money(payday.windowSpending, quarter.currency)} was spent in the first five days after deposits. The monthly cost shown is the amount above an even daily pace.`, Math.round(payday.excess / divisor)));
  return findings.sort((a, b) => b.monthlyCost - a.monthlyCost || a.id.localeCompare(b.id));
}

const noSavingReasons: Partial<Record<Category, string>> = {
  housing: 'No automatic saving is claimed: a rent or mortgage change needs your own verified quote.',
  health: 'No price assumption is made for health spending; review bills or coverage directly.',
  utilities: 'No matching merchant estimate is available; a real plan quote is needed.',
  other: 'Categorize these purchases first so a realistic rule can be evaluated.',
  subscriptions: 'No recurring cancel target was found, and no lower-tier price is assumed.',
  transport: 'No repeatable trip target or built-in transit alternative matched.',
  groceries: 'No repeatable trip target or built-in grocery alternative matched.',
  dining: 'No repeatable trip target or built-in food alternative matched.',
  shopping: 'There are too few purchases for a reliable reduction target.',
  entertainment: 'There are too few purchases for a reliable reduction target.',
  travel: 'There are too few purchases for a reliable reduction target.',
  fees: 'No avoidable fee amount was recorded.',
};

export function buildQuarterlyReport(statementRows: Transaction[], goal: Goal, reviews: SuggestionReview[] = [], endMonth?: string) {
  const currency = goal.currency ?? 'USD';
  const allTransactions = mergeTruncatedMerchants(statementRows);
  const quarter = quarterForTransactions(allTransactions, currency, endMonth);
  const prior = previousQuarter(quarter);
  const currentRows = allTransactions.filter(t => inQuarter(t, quarter));
  const rows = spendingRows(allTransactions, quarter);
  const previousRows = spendingRows(allTransactions, prior);
  // One coverage rule for every monthly figure in the report: income, spending, categories, stores and findings.
  const coverage = reportCoverage(allTransactions, currency, quarter.months);
  const basisMonths = coverage.basisMonths;
  const priorCoverage = reportCoverage(allTransactions, currency, prior.months);
  const priorBasis = priorCoverage.basisMonths;
  const merchantBase = summarizeGroups(rows, quarter, 'merchant', basisMonths, coverage.monthEquivalent);
  const categoryGroups = summarizeGroups(rows, quarter, 'category', basisMonths, coverage.monthEquivalent);
  const merchantGroups: MerchantQuarterGroup[] = merchantBase.map(group => {
    const evaluated = evaluateGroup(group, merchantBase);
    return { ...group, kind: 'merchant', evaluations: evaluated.evaluations, options: evaluated.suggestions };
  });
  const ranked = rankSuggestions(applySuggestionReviews(merchantGroups, reviews));
  const dismissedSuggestions = merchantGroups.flatMap(group => group.options).filter(suggestion => reviews.some(review => review.suggestionId === suggestion.id && review.dismissed));
  const legacy = buildReport(currentRows, { ...goal, currency }, coverage);
  const plan = ranked.slice(0, 5);
  const planSavings = plan.reduce((sum, suggestion) => sum + suggestion.savings, 0);
  const projected = legacy.leftover + planSavings > 0 ? addMonths(quarter.last, Math.ceil(Math.max(0, goal.amount - goal.startingSavings) / (legacy.leftover + planSavings))) : null;
  const previousMerchants = summarizeGroups(previousRows, prior, 'merchant', priorBasis, priorCoverage.monthEquivalent);
  const previousCategories = summarizeGroups(previousRows, prior, 'category', priorBasis, priorCoverage.monthEquivalent);
  const quarterSpending = rows.reduce((sum, t) => sum - t.amount, 0);
  const previousSpending = previousRows.reduce((sum, t) => sum - t.amount, 0);
  const comparison: QuarterComparison = {
    quarter: prior,
    spending: previousSpending,
    spendingChange: quarterSpending - previousSpending,
    categories: [...new Set([...categoryGroups.map(group => group.category), ...previousCategories.map(group => group.category)])].map(category => {
      const current = categoryGroups.find(item => item.category === category)?.total ?? 0;
      const previous = previousCategories.find(item => item.category === category)?.total ?? 0;
      return { category, current, previous, change: current - previous };
    }),
    merchants: [...new Set([...merchantBase.map(group => group.key), ...previousMerchants.map(group => group.key)])].map(key => {
      const current = merchantBase.find(item => item.key === key);
      const previous = previousMerchants.find(item => item.key === key);
      const group = current ?? previous!;
      return { key, merchant: group.merchant, name: group.name, current: current?.total ?? 0, previous: previous?.total ?? 0, change: (current?.total ?? 0) - (previous?.total ?? 0), currentTrips: current?.trips ?? 0, previousTrips: previous?.trips ?? 0 };
    }),
  };
  const categoryCoverage: CategoryCoverage[] = categoryGroups.map(group => {
    const suggestionIds = ranked.filter(s => s.category === group.category).map(s => s.id);
    const allDismissed = dismissedSuggestions.some(suggestion => suggestion.category === group.category);
    const reason = suggestionIds.length ? null : allDismissed ? 'All calculated options for this category are dismissed; restore one to include it again.' : noSavingReasons[group.category] ?? 'No realistic, evidence-based saving rule matched this spending.';
    return { category: group.category, name: categoryLabels[group.category], total: group.total, monthlyAverage: group.monthlyAverage, suggestionIds, reason };
  });
  const coverageTotal = categoryCoverage.reduce((sum, category) => sum + category.total, 0);
  return {
    ...legacy,
    currency,
    quarter,
    previousQuarter: prior,
    comparison,
    merchantGroups,
    categoryGroups,
    suggestions: ranked,
    dismissedSuggestions,
    findings: buildFindings(currentRows, merchantBase, quarter, basisMonths, coverage.monthEquivalent),
    categoryCoverage,
    coverageTotal,
    quarterSpending,
    fullyCovered: coverageTotal === quarterSpending,
    mostlyUnsorted: otherShareTooHigh(categoryCoverage.find(c => c.category === 'other')?.total ?? 0, quarterSpending),
    plan,
    planSavings,
    projected,
  };
}

export type QuarterlyReport = ReturnType<typeof buildQuarterlyReport>;

export function suggestionToCommitment(suggestion: QuarterSuggestion, startedMonth: string): Commitment {
  return {
    id: suggestion.id,
    category: suggestion.category,
    title: suggestion.title,
    description: suggestion.description,
    baseline: suggestion.baseline,
    target: suggestion.target,
    savings: suggestion.savings,
    difficulty: suggestion.difficulty,
    metric: suggestion.metric,
    startedMonth,
    currency: suggestion.currency,
    merchant: suggestion.merchant,
    strategy: suggestion.strategy,
    confidence: suggestion.confidence,
  };
}

export function suggestionRangeText(suggestion: QuarterSuggestion) {
  if (suggestion.monthlyLow === suggestion.monthlyHigh) return money(suggestion.savings, suggestion.currency);
  return `${money(suggestion.monthlyLow, suggestion.currency)}–${money(suggestion.monthlyHigh, suggestion.currency)}`;
}

export function allStrategyCategories() {
  return categories.filter(category => category !== 'income');
}

// More than 30% of spending in "Other" means categories need fixing before the plan is useful.
export const otherShareTooHigh = (otherTotal: number, spending: number) => spending > 0 && otherTotal / spending > 0.3;
