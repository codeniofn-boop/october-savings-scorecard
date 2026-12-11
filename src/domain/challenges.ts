// Savings challenges: one-month, opt-in goals drawn from your own habits.
// Saved as one-month commitments (id starts with "challenge:"), so they need no database change.
import { addMonths, categoryLabels, money, type Category, type Commitment, type Currency, type Transaction } from './engine';
import { displayMerchantName } from './merchant';
import { statementMonths } from './monthly';

export const isChallenge = (c: { id: string }) => c.id.startsWith('challenge:');

const flexible: Category[] = ['dining', 'shopping', 'entertainment'];
const personalTransfers = 'personal transfers';

/** Complete statement months up to `month` (a month is complete when it starts by the 10th and runs past the 20th). */
function completeMonths(rows: Transaction[], currency: Currency, month: string) {
  const days = (m: string) => rows.filter(t => t.date.startsWith(m)).map(t => Number(t.date.slice(8, 10)));
  return statementMonths(rows, currency).filter(m => m <= month && Math.min(...days(m)) <= 10 && Math.max(...days(m)) >= 20).slice(-3);
}

/** Up to three challenges for the month after `month`, biggest likely saving first, varied by kind of spending. */
export function suggestChallenges(transactions: Transaction[], currency: Currency, month: string): Commitment[] {
  const rows = transactions.filter(t => (t.currency ?? 'USD') === currency && !t.excluded);
  const months = completeMonths(rows, currency, month);
  if (!months.length) return [];
  const next = addMonths(month, 1).slice(0, 7);
  const spending = rows.filter(t => t.amount < 0 && months.includes(t.date.slice(0, 7)) && t.merchant !== personalTransfers);
  const perMonth = (list: Transaction[]) => Math.round(list.reduce((sum, t) => sum - t.amount, 0) / months.length);
  const base = (kind: string, key: string) => ({ id: `challenge:${kind}:${key}:${next}`, startedMonth: next, currency, description: '' });
  const candidates: Commitment[] = [];

  const byMerchant = new Map<string, Transaction[]>();
  for (const t of spending.filter(t => flexible.includes(t.category))) byMerchant.set(t.merchant, [...(byMerchant.get(t.merchant) ?? []), t]);
  for (const [merchant, list] of byMerchant) {
    const visits = list.length / months.length;
    const spend = perMonth(list);
    const name = displayMerchantName(merchant, list[0]!.category);
    if (visits >= 6) {
      const target = Math.floor(visits / 2);
      candidates.push({ ...base('fewer-visits', merchant), category: list[0]!.category, merchant, title: `${name} ${target} times or fewer`, description: `You usually go about ${Math.round(visits)} times a month.`, metric: 'count', baseline: Math.round(visits), target, savings: Math.round((visits - target) * spend / visits), difficulty: 'Moderate' });
    } else if (visits >= 2 && spend >= 2000) {
      candidates.push({ ...base('no-merchant', merchant), category: list[0]!.category, merchant, title: `No ${name} for a month`, description: `You usually spend about ${money(spend, currency)} a month here.`, metric: 'count', baseline: Math.round(visits), target: 0, savings: spend, difficulty: visits >= 4 ? 'Hard' : 'Moderate' });
    }
  }
  for (const category of flexible) {
    const spend = perMonth(spending.filter(t => t.category === category));
    if (spend < 10000) continue;
    const cap = Math.floor(spend * 0.8 / 1000) * 1000;
    candidates.push({ ...base('category-cap', category), category, title: `Keep ${categoryLabels[category]} under ${money(cap, currency)}`, description: `You usually spend about ${money(spend, currency)} a month on this.`, metric: 'spend', baseline: spend, target: cap, savings: spend - cap, difficulty: 'Moderate' });
  }
  const fees = perMonth(spending.filter(t => t.category === 'fees'));
  if (fees > 0) candidates.push({ ...base('fee-free', 'fees'), category: 'fees', title: 'A fee-free month', description: `Bank fees have averaged ${money(fees, currency)} a month.`, metric: 'spend', baseline: fees, target: 0, savings: fees, difficulty: 'Easy' });

  const ranked = candidates.sort((a, b) => b.savings - a.savings);
  const picked: Commitment[] = [];
  for (const c of ranked) if (picked.length < 3 && !picked.some(p => p.category === c.category)) picked.push(c);
  for (const c of ranked) if (picked.length < 3 && !picked.includes(c)) picked.push(c);
  return picked.sort((a, b) => b.savings - a.savings);
}

/** Challenges met across saved check-ins. */
export function challengesCompleted(scorecards: { results: { id: string; status: string }[] }[]) {
  return scorecards.reduce((sum, s) => sum + s.results.filter(r => isChallenge(r) && r.status === 'met').length, 0);
}
