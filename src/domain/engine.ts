import Papa from 'papaparse';

export const categories = ['housing', 'groceries', 'dining', 'transport', 'subscriptions', 'shopping', 'utilities', 'health', 'entertainment', 'travel', 'fees', 'income', 'other'] as const;
export type Category = typeof categories[number];
export const categoryLabels: Record<Category, string> = { housing: 'Housing', groceries: 'Groceries', dining: 'Dining & delivery', transport: 'Transport', subscriptions: 'Subscriptions', shopping: 'Shopping', utilities: 'Bills & utilities', health: 'Health', entertainment: 'Entertainment', travel: 'Travel', fees: 'Fees & interest', income: 'Income', other: 'Other' };
export const fixedCategories: Category[] = ['housing', 'subscriptions', 'utilities', 'fees'];
export const currencies = ['CAD', 'USD'] as const;
export type Currency = typeof currencies[number];
export type Strategy = 'cancel' | 'reduce' | 'switch-store' | 'switch-plan' | 'negotiate' | 'loyalty' | 'avoid-fees' | 'timing-bulk';
export type Confidence = 'exact' | 'published price' | 'estimate range';
export interface Transaction { id: string; date: string; merchant: string; description: string; amount: number; currency: Currency; category: Category; excluded: boolean; sample: boolean; }
export interface Goal { name: string; amount: number; date: string; income: number | null; startingSavings: number; currency: Currency; }
export interface Change { id: string; category: Category; title: string; description: string; baseline: number; target: number; savings: number; difficulty: 'Easy' | 'Moderate' | 'Hard'; metric: 'count' | 'spend'; currency?: Currency; merchant?: string; strategy?: Strategy; confidence?: Confidence; }
export interface Commitment extends Change { startedMonth: string; sample?: boolean; }
export interface Mapping { date: string; description: string; amount: string; debit: string; credit: string; dateOrder: 'MDY' | 'DMY'; expensePositive: boolean; }
export interface ParseResult { transactions: Transaction[]; headers: string[]; rows: Record<string, string>[]; mapping: Mapping; needsMapping: boolean; rejected: number; currency: Currency; /** Most rows are positive store purchases: ask whether positive means spending (answer in mapping.expensePositive). */ positivePurchases: boolean; /** The file had no header row; columns are named "Column 1", "Column 2", ... */ noHeader: boolean; }
export const money = (cents: number, currency: Currency = 'USD') => new Intl.NumberFormat(currency === 'CAD' ? 'en-CA' : 'en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(cents / 100);
/** A single purchase, shown to the cent ($4.25); totals and averages use money() in whole dollars. */
export const exactMoney = (cents: number, currency: Currency = 'USD') => new Intl.NumberFormat(currency === 'CAD' ? 'en-CA' : 'en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
import { maskSensitive } from './mask';
import { reportCoverage, type ReportCoverage } from './coverage';
import { cleanMerchant, displayMerchantName, personToPerson } from './merchant';
export { maskSensitive };
export const normalizeMerchant = cleanMerchant;
const displayMerchant = (t: Transaction) => t.merchant ? displayMerchantName(t.merchant, t.category) : t.description;
const rules: [RegExp, Category][] = [ [/shoppers/, 'health'], [/payroll|salary|direct deposit/, 'income'], [/\brent\b|mortgage/, 'housing'], [/whole foods|trader joe|grocery|market|aldi|kroger|loblaws|no frills|freshco|sobeys|food basics|real canadian superstore|\bmetro\b/, 'groceries'], [/doordash|uber eats|skip the dishes|restaurant|cafe|coffee|chipotle|sweetgreen|pizza|starbucks|tim hortons|\b(?:bbq|grill|kitchen|sushi|pho|ramen|bar|pub|diner|bistro|shawarma|burgers?|tacos?|bakery|korean|thai|indian)\b|\ba and w\b|harvey s|mary brown|popeyes|mcdonald|\bsubway\b|freshii/, 'dining'], [/convenien|\bvariety\b|\bmart\b|hasty market|mac s|circle k|lcbo|beer store/, 'groceries'], [/uber|lyft|\bshell\b|transit|\bgas\b|\bttc\b|presto|translink|compass|\besso\b|petro|husky|pioneer|ultramar/, 'transport'], [/netflix|spotify|hulu|adobe|icloud|amazon prime|crave|disney|\bgym\b|fitness/, 'subscriptions'], [/amazon|target|zara|nike|store|walmart|costco|dollarama|canadian tire|best ?buy|\bstaples\b|\bikea\b|\bwinners\b|homesense|marshalls|sport ?chek|home depot|\brona\b|\blowe ?'? ?s\b|\bindigo\b|^h ?&? ?m\b|uniqlo|old navy|\bgap\b|hudson'?s bay|\bsimons\b|\bebay\b|\betsy\b/, 'shopping'], [/electric|water|internet|verizon|utility|rogers|bell mobility|bell canada|telus|fido|koodo|public mobile|virgin plus/, 'utilities'], [/pharmacy|doctor|dental|cvs|shoppers/, 'health'], [/cinema|theater|concert/, 'entertainment'], [/airline|hotel|airbnb/, 'travel'], [/overdraft|interest|late fee|bank fee|(?:account|plan|maintenance|service|annual|monthly) fee|\bnsf\b|service charge/, 'fees'] ];
export function categorize(description: string): Category { if (personToPerson.test(description)) return /\brent\b|\blandlord\b/i.test(description) ? 'housing' : 'other'; const merchant = normalizeMerchant(description); return rules.find(([r]) => r.test(merchant))?.[1] ?? 'other'; }
// Rows saved before the e-Transfer rule keep their old category (often "fees"); sent person-to-person payments follow the current rule on load.
// A store refund, return or reversal is money back from a purchase, not income (PP-007). Tax and government refunds stay income.
const refundWords = /\brefund|\breturn(?:ed)?\b|\breversal\b|\brembours|merchandise credit|\bcredit voucher\b/i;
const governmentRefund = /\btax\b|\bcra\b|\birs\b|\bgst\b|\bhst\b|canada revenue|\bgovernment\b|\bgouv/i;
export const isRefund = (description: string, amountCents: number) => amountCents > 0 && !personToPerson.test(description) && refundWords.test(description) && !governmentRefund.test(description);
/** Income is money in that is filed as income: refunds filed under a store don't count. */
/** The store a refund came from: the description without the refund words. */
const refundStore = (description: string) => description.replace(new RegExp(refundWords.source, 'gi'), ' ').replace(/\s+/g, ' ').trim();
export const isIncome = (t: { amount: number; category: Category }) => t.amount > 0 && t.category === 'income';
export function savedCategory(description: string, amountCents: number, stored: Category): Category { return (amountCents < 0 && personToPerson.test(description)) ? categorize(description) : stored === 'income' && isRefund(description, amountCents) ? categorize(refundStore(description)) : stored; }
// Own-account transfers and card payments are excluded; e-Transfers to people (rent, splitting bills) are real spending.
// Paying a credit card from chequing by bill payment ("Bill payment - RBC VISA", "BILL PMT MASTERCARD BMO"): the purchases are already on the card statement.
const cardBillPayment = /\b(?:bill\s*(?:payment|pmt|pymt)|pre-?\s?authori[sz]ed\s+(?:debit|payment|pmt)|misc\.?\s+(?:payment|pmt)|online\s+banking\s+payment)\b.*\b(?:visa|master\s?card|amex|american\s+express|capital\s+one|credit\s+card)\b/i;
export function excluded(description: string) { return !personToPerson.test(description) && (cardBillPayment.test(description) || /\btransfer\b|credit card payment|card autopay|\bpayment\b[\s-]*(?:received[\s-]*)?(?:-\s*)?thank you|paiement\s*-?\s*merci|^payment from\b/i.test(description)); }
const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const fullMonthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function parseDate(input: string, order: 'MDY' | 'DMY' = 'MDY'): string | null {
  let year: number, month: number, day: number;
  const iso = input.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  const local = input.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  // Month-name dates many banks export: "1 Sep 2026", "01-Sep-2026", "Sep 1, 2026", "September 1, 2026"; and "20260901".
  const dayFirst = input.trim().match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s,-]+(\d{2,4})$/);
  const monthFirst = input.trim().match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  const compact = input.trim().match(/^(\d{4})(\d{2})(\d{2})$/);
  const monthNumber = (name: string) => { const i = monthNames.indexOf(name.slice(0, 3).toLowerCase()); return i < 0 || (name.length > 3 && !fullMonthNames[i]!.startsWith(name.toLowerCase().replace(/\.$/, ''))) ? NaN : i + 1; };
  if (iso) { year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]); }
  else if (local) { year = Number(local[3]); if (year < 100) year += 2000; month = Number(order === 'MDY' ? local[1] : local[2]); day = Number(order === 'MDY' ? local[2] : local[1]); }
  else if (dayFirst) { day = Number(dayFirst[1]); month = monthNumber(dayFirst[2]!); year = Number(dayFirst[3]); if (year < 100) year += 2000; }
  else if (monthFirst) { month = monthNumber(monthFirst[1]!); day = Number(monthFirst[2]); year = Number(monthFirst[3]); }
  else if (compact) { year = Number(compact[1]); month = Number(compact[2]); day = Number(compact[3]); }
  else return null;
  if (!Number.isFinite(month)) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}
export function parseAmount(value: string): number | null {
  // Bank suffixes: "12.34-" and "12.34 DR" are money out, "12.34 CR" is money in.
  const suffix = value.trim().match(/^(.*?)\s*(-|DR|CR)$/i);
  if (suffix && suffix[1] && !/^[+-]/.test(suffix[1].trim())) { const base = parseAmount(suffix[1]); return base === null ? null : suffix[2]!.toUpperCase() === 'CR' ? Math.abs(base) : -Math.abs(base); }
  // French-style "4,85" or "2 100,00 $": a comma followed by exactly two digits at the end is the decimal mark.
  const frenchDecimal = value.trim().replace(/\s*\$$/, '').match(/^([+-]?\(?)(\d{1,3}(?:[\s\u00a0.]\d{3})*|\d+),(\d{2})(\)?)$/);
  if (frenchDecimal) return parseAmount(`${frenchDecimal[1]}${frenchDecimal[2]!.replace(/[\s\u00a0.]/g, '')}.${frenchDecimal[3]}${frenchDecimal[4]}`);
  const cleaned = value.trim().replace(/(?:CA|US|C)?\$/gi, '').replace(/[£€,\s]/g, '').replace(/^\((.*)\)$/, '-$1'); if (!cleaned || !/^[+-]?\d+(\.\d{1,2})?$/.test(cleaned)) return null; return Math.round(Number(cleaned) * 100); }
export function fingerprint(t: Pick<Transaction, 'date' | 'merchant' | 'amount'> & { currency?: Currency }) { const base = `${t.date}|${t.merchant}|${t.amount}`; return t.currency === 'CAD' ? `CAD|${base}` : base; }
export function deduplicate(existing: Transaction[], incoming: Transaction[]) { const found = new Set(existing.map(t => t.id)); return [...existing, ...incoming.filter(t => { if (found.has(t.id)) return false; found.add(t.id); return true; })]; }
// Money coming in on a card or account: refunds, deposits and rewards are not purchases even when the file shows them as positive.
const moneyIn = /refund|return|reversal|rebate|cash ?back|reward|deposit|interest (?:paid|earned)|\bcredit\b/i;
const looksLikePurchase = (description: string) => !personToPerson.test(description) && !excluded(description) && !moneyIn.test(description) && categorize(description) !== 'income';
/** Card exports that list purchases as positive numbers: over 70% of rows positive, and most of those look like store purchases. */
export function positivePurchaseFile(rows: Pick<Transaction, 'description' | 'amount'>[]) { const positive = rows.filter(t => t.amount > 0); return rows.length >= 3 && positive.length / rows.length > 0.7 && positive.filter(t => looksLikePurchase(t.description)).length / positive.length >= 0.5; }
/** A first row holding a date and an amount is data, not column names (many Canadian bank exports have no header). */
const isDataRow = (cells: string[]) => { const d = cells.findIndex(c => Boolean(parseDate(c, 'MDY') ?? parseDate(c, 'DMY'))); return d >= 0 && cells.some((c, i) => i !== d && parseAmount(c) !== null); };
// Without a header, guess columns from the values: first date column, first text column, then one full amount column or a debit/credit pair (never the running balance after them).
function guessColumns(headers: string[], rows: Record<string, string>[]): Pick<Mapping, 'date' | 'description' | 'amount' | 'debit' | 'credit'> {
  const values = (h: string) => rows.map(r => (r[h] ?? '').trim());
  const date = headers.find(h => values(h).every(v => Boolean(parseDate(v, 'MDY') ?? parseDate(v, 'DMY')))) ?? '';
  const description = headers.find(h => h !== date && values(h).some(v => /[a-z]/i.test(v) && parseAmount(v) === null)) ?? '';
  const money = headers.filter(h => h !== date && h !== description && values(h).some(Boolean) && values(h).every(v => !v || parseAmount(v) !== null));
  const [first = '', second = ''] = money; const filled = (h: string) => values(h).map(Boolean);
  if (first && filled(first).every(Boolean)) return { date, description, amount: first, debit: '', credit: '' };
  if (second && filled(first).every((f, i) => f !== filled(second)[i])) return { date, description, amount: '', debit: first, credit: second };
  return { date, description, amount: '', debit: '', credit: '' };
}
// Column names Canadian and US banks use, in order of preference (English and French). The first pattern that matches a header wins.
const columnNames = {
  date: [/^(transaction |posting |posted )?date$/i, /^(transaction|transfer) date$|^date (posted|of transaction|de (la )?transaction|d'op[ée]ration)$/i, /^date/i, /date$/i],
  description: [/^(description( 1)?|merchant name|name|payee|transaction details|details|libell[ée]|transaction description)$/i, /description|merchant name|payee|details|libell[ée]/i, /merchant|memo/i],
  amount: [/^(amount|montant|cad\$|amount \(cad\)|transaction amount)$/i, /transaction amount|^amount|montant/i],
  debit: [/d[ée]bit|withdrawal|retrait|funds out|money out|paid out|^charges?$/i],
  credit: [/cr[ée]dit|deposit|d[ée]p[ôo]t|funds in|money in|paid in/i],
};
function headerColumns(headers: string[]): Pick<Mapping, 'date' | 'description' | 'amount' | 'debit' | 'credit'> {
  const pick = (patterns: RegExp[], skip: string[] = []) => { for (const p of patterns) { const found = headers.find(h => !skip.includes(h) && p.test(h)); if (found) return found; } return ''; };
  const date = pick(columnNames.date);
  const description = pick(columnNames.description, [date]);
  const amount = pick(columnNames.amount, [date, description]);
  return { date, description, amount, debit: pick(columnNames.debit, [date, description, amount]), credit: pick(columnNames.credit, [date, description, amount]) };
}
/** Some banks put a few lines above the column names ("Following data is valid as of …"): start from the first row that looks like column names. */
function dropPreamble(text: string) {
  const lines = text.split(/\r?\n/);
  const start = lines.slice(0, 15).findIndex(line => { const cells = Papa.parse<string[]>(line).data[0] ?? []; return cells.length >= 3 && cells.some(c => /date/i.test(c)) && !isDataRow(cells); });
  return start > 0 ? lines.slice(start).join('\n') : text;
}
export function parseCSV(text: string, custom?: Mapping, sample = false, currency: Currency = 'USD'): ParseResult {
  const clean = dropPreamble(text.replace(/^\uFEFF/, ''));
  const firstRow = Papa.parse<string[]>(clean, { preview: 1, skipEmptyLines: 'greedy' }).data[0] ?? [];
  const noHeader = isDataRow(firstRow);
  let parsed: { data: Record<string, string>[]; errors: unknown[] }, headers: string[];
  if (noHeader) { const grid = Papa.parse<string[]>(clean, { skipEmptyLines: 'greedy' }); headers = Array.from({ length: Math.max(...grid.data.map(r => r.length)) }, (_, i) => `Column ${i + 1}`); parsed = { data: grid.data.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))), errors: grid.errors }; }
  else { const withHeader = Papa.parse<Record<string, string>>(clean, { header: true, skipEmptyLines: 'greedy', transformHeader: h => h.trim() }); headers = withHeader.meta.fields ?? []; parsed = withHeader; }
  let mapping: Mapping = custom ?? { ...(noHeader ? guessColumns(headers, parsed.data) : headerColumns(headers)), dateOrder: 'MDY', expensePositive: false };
  const validColumns = Boolean(mapping.date && mapping.description && (mapping.amount || (mapping.debit && mapping.credit)));
  const read = (m: Mapping) => {
    const transactions: Transaction[] = [];
    const counts = new Map<string, number>(); let rejected = 0;
    for (const row of parsed.data) {
      const date = parseDate(row[m.date] ?? '', m.dateOrder);
      const description = maskSensitive(row[m.description] ?? '').trim();
      let amount = m.amount ? parseAmount(row[m.amount] ?? '') : null;
      if (!m.amount) { const debit = parseAmount(row[m.debit] ?? '') ?? 0; const credit = parseAmount(row[m.credit] ?? '') ?? 0; amount = Math.abs(credit) - Math.abs(debit); }
      if (!validColumns || !date || !description || amount === null || amount === 0) { rejected++; continue; }
      if (m.expensePositive) amount = -amount;
      const merchant = normalizeMerchant(description); const key = fingerprint({ date, merchant, amount, currency }); const occurrence = (counts.get(key) ?? 0) + 1; counts.set(key, occurrence);
      transactions.push({ id: `${key}|${occurrence}`, date, merchant, description, amount, currency, category: amount > 0 ? (isRefund(description, amount) ? categorize(refundStore(description)) : 'income') : categorize(description), excluded: excluded(description), sample });
    }
    return { transactions, rejected };
  };
  let { transactions, rejected } = read(mapping);
  // Only a single signed amount column can hide the card convention; the user confirms the sign on the review step (default: purchases are spending).
  const positivePurchases = !custom && Boolean(mapping.amount) && positivePurchaseFile(transactions);
  if (positivePurchases) { mapping = { ...mapping, expensePositive: true }; ({ transactions, rejected } = read(mapping)); }
  const ambiguousDates = !custom && parsed.data.some(row => { const value = row[mapping.date] ?? ''; const match = value.match(/^(\d{1,2})[-/](\d{1,2})[-/]/); return match && Number(match[1]) <= 12 && Number(match[2]) <= 12; });
  // An explicit mapping confirms dates and signs; default detection remains conservative, and numbered columns are always confirmed.
  return { transactions, headers, rows: parsed.data, mapping, needsMapping: !validColumns || rejected > 0 || Boolean(ambiguousDates) || parsed.errors.length > 0 || (noHeader && !custom), rejected, currency, positivePurchases, noHeader };
}
export function monthsBetween(start: string, end: string) { const a = start.split('-').map(Number), b = end.split('-').map(Number); return ((b[0] ?? 0) - (a[0] ?? 0)) * 12 + (b[1] ?? 0) - (a[1] ?? 0) + 1; }
export function addMonths(month: string, count: number) { const [y = 2026, m = 1] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 10); }
export function recurringCharges(transactions: Transaction[]) {
  const groups = new Map<string, Transaction[]>();
  transactions.filter(t => t.amount < 0 && !t.excluded).forEach(t => groups.set(t.merchant, [...(groups.get(t.merchant) ?? []), t]));
  return [...groups.entries()].flatMap(([merchant, unsorted]) => {
    const rows = [...unsorted].sort((a,b) => a.date.localeCompare(b.date)); const uniqueMonths = new Set(rows.map(t => t.date.slice(0,7)));
    const dates = [...new Set(rows.map(t => t.date))]; const intervals = dates.slice(1).map((d,i) => (Date.parse(d) - Date.parse(dates[i] ?? d)) / 86400000);
    if (uniqueMonths.size < 2 || !intervals.some(d => d >= 25 && d <= 35)) return [];
    const first = rows[0], last = rows.at(-1); if (!first || !last) return [];
    const monthly: Record<string, Transaction[]> = {}; rows.forEach(t => { const m = t.date.slice(0,7); monthly[m] = [...(monthly[m] ?? []), t]; });
    const duplicate = Object.values(monthly).some(month => month.some((t,i) => month.slice(i+1).some(other => other.amount === t.amount && other.date !== t.date)));
    return [{ merchant, name: displayMerchant(last), category: last.category, amount: Math.abs(last.amount), increase: Math.max(0, Math.abs(last.amount) - Math.abs(first.amount)), duplicate, months: uniqueMonths.size }];
  });
}
/** Monthly figures are averaged over the months in `basis` (complete statement months); totals always keep every transaction. */
export function buildReport(transactions: Transaction[], goal: Goal, basis?: ReportCoverage) {
  const currency = goal.currency ?? 'USD';
  const currencyRows = transactions.filter(t => (t.currency ?? 'USD') === currency);
  const active = currencyRows.filter(t => !t.excluded); const monthKeys = [...new Set(currencyRows.map(t => t.date.slice(0,7)))].sort();
  const last = monthKeys.at(-1) ?? '2026-09'; const first = addMonths(last, -2).slice(0,7);
  const coverage = basis ?? reportCoverage(currencyRows, currency, [0,1,2].map(i => addMonths(first,i).slice(0,7)));
  // One divisor for every monthly figure: the number of months the averages are taken over.
  const months = coverage.monthEquivalent ?? Math.max(1, coverage.basisMonths.length); const averaged = active.filter(t => coverage.basisMonths.includes(t.date.slice(0,7)));
  const incomeTotal = averaged.filter(isIncome).reduce((s,t) => s+t.amount,0);
  const spendTotal = averaged.filter(t => t.amount < 0).reduce((s,t) => s-t.amount,0);
  const income = goal.income ?? Math.round(incomeTotal/months); const spending = Math.round(spendTotal/months); const leftover = income-spending;
  const byCategory = categories.filter(c => c !== 'income').map(category => { const rows = active.filter(t => t.category === category && t.amount < 0); const basisRows = averaged.filter(t => t.category === category && t.amount < 0); return { category, name: categoryLabels[category], total: rows.reduce((s,t) => s-t.amount,0), monthly: Math.round(basisRows.reduce((s,t) => s-t.amount,0)/months), count: rows.length, monthlyCount: Math.round(basisRows.length/months), fixed: fixedCategories.includes(category) }; }).sort((a,b) => b.total-a.total);
  const monthly = Array.from({ length: 3 }, (_,i) => { const month = addMonths(first,i).slice(0,7); const rows = active.filter(t => t.date.startsWith(month)); const earned = goal.income ?? rows.filter(isIncome).reduce((s,t) => s+t.amount,0); const spent = rows.filter(t => t.amount<0).reduce((s,t) => s-t.amount,0); return { month, name: new Date(month+'-02').toLocaleDateString('en-US',{ month: 'short', timeZone: 'UTC' }), income: earned, spending: spent, saved: earned-spent }; });
  const monthsRemaining = Math.max(1, monthsBetween(last,goal.date)-1); const required = Math.ceil(Math.max(0,goal.amount-goal.startingSavings)/monthsRemaining); const gap = Math.max(0,required-leftover);
  const recurring = recurringCharges(active);
  const changes: Change[] = [];
  for (const category of ['dining','shopping','transport','entertainment'] as Category[]) { const stat = byCategory.find(s => s.category===category); if (!stat || stat.monthlyCount<2) continue; const ratio = category==='dining' ? .5 : .7; const target = Math.max(1,Math.floor(stat.monthlyCount*ratio)); const savings = Math.round(stat.monthly*(1-target/stat.monthlyCount)); changes.push({ id: category, category, title: category==='dining' ? 'Make room for home-cooked nights' : category==='shopping' ? 'Give impulse buys a little space' : category==='transport' ? 'Swap a few rides for transit' : 'Choose your favorite outings', description: `Go from ${stat.monthlyCount} to ${target} ${categoryLabels[category].toLowerCase()} purchases a month.`, baseline: stat.monthlyCount, target, savings, difficulty: category==='transport' ? 'Moderate' : 'Easy', metric: 'count' }); }
  const subscription = byCategory.find(s=>s.category==='subscriptions'); if(subscription && subscription.monthly>0) { const target=Math.round(subscription.monthly*.75); changes.push({ id:'subscriptions', category:'subscriptions', title:'Keep the subscriptions you love', description:`Set a monthly subscription budget of ${money(target)}, down from ${money(subscription.monthly)}.`, baseline:subscription.monthly,target,savings:subscription.monthly-target,difficulty:'Easy',metric:'spend' }); }
  const fees = byCategory.find(s=>s.category==='fees'); if(fees && fees.monthly>0) changes.push({ id:'fees',category:'fees',title:'Make bank fees a thing of the past',description:`Review payment dates to bring fees from ${money(fees.monthly)} to $0 a month.`,baseline:fees.monthly,target:0,savings:fees.monthly,difficulty:'Easy',metric:'spend' });
  changes.sort((a,b)=> (b.savings/(b.difficulty==='Easy'?1:1.5))-(a.savings/(a.difficulty==='Easy'?1:1.5)));
  const plan = changes.slice(0,5); const planSavings = plan.reduce((s,c)=>s+c.savings,0); const projected = leftover+planSavings>0 ? addMonths(last, Math.ceil(Math.max(0,goal.amount-goal.startingSavings)/(leftover+planSavings))) : null;
  const small = averaged.filter(t=>t.amount<0 && t.amount>-1500); const weekday = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name,i)=>({name,total:Math.round(averaged.filter(t=>t.amount<0 && new Date(t.date+'T00:00:00Z').getUTCDay()===i).reduce((s,t)=>s-t.amount,0)/months)}));
  const merchantMap = new Map<string, {name:string;total:number;count:number}>(); active.filter(t=>t.amount<0).forEach(t=>{ const prev=merchantMap.get(t.merchant); merchantMap.set(t.merchant,{name:displayMerchant(t),total:(prev?.total??0)-t.amount,count:(prev?.count??0)+1}); });
  const paydayDates = averaged.filter(isIncome).map(t=>Date.parse(t.date)); const afterPayday = averaged.filter(t=>t.amount<0 && paydayDates.some(d=>Date.parse(t.date)>=d && Date.parse(t.date)-d<5*86400000)).reduce((s,t)=>s-t.amount,0);
  const categoryChanges = byCategory.map(c => { const prevMonth=monthly.at(-2)?.month; const recent=active.filter(t=>t.category===c.category && t.amount<0 && t.date.startsWith(last)).reduce((s,t)=>s-t.amount,0); const previous=prevMonth?active.filter(t=>t.category===c.category && t.amount<0 && t.date.startsWith(prevMonth)).reduce((s,t)=>s-t.amount,0):0; return {...c,recent,previous,change:recent-previous}; });
  return { months, coverage, first,last,income,spending,leftover,byCategory,monthly,required,gap,recurring,plan,planSavings,projected,fixed:byCategory.filter(c=>c.fixed).reduce((s,c)=>s+c.monthly,0), flexible:byCategory.filter(c=>!c.fixed).reduce((s,c)=>s+c.monthly,0),smallMonthly:Math.round(small.reduce((s,t)=>s-t.amount,0)/months),smallCount:Math.round(small.length/months),weekday,topMerchants:[...merchantMap.values()].sort((a,b)=>b.total-a.total).slice(0,5),frequentMerchants:[...merchantMap.values()].sort((a,b)=>b.count-a.count).slice(0,5),afterPayday:Math.round(afterPayday/months),categoryChanges,fees:fees?.monthly??0 };
}
/** Scorecards with the same key show the same numbers, so saving one again would change nothing. */
export function scorecardKey(month: string, s: { saved: number; cumulative: number; projected: string | null; adjustment: string; results: { id: string; actual: number; status: string }[] }) {
  return JSON.stringify([month.slice(0, 7), s.saved, s.cumulative, s.projected?.slice(0, 7) ?? null, s.adjustment, s.results.map(r => [r.id, r.actual, r.status]).sort()]);
}
export function scoreCommitments(transactions: Transaction[], commitments: Commitment[], goal: Goal, month: string) {
  const currency = goal.currency ?? 'USD';
  const currencyTransactions = transactions.filter(t => (t.currency ?? 'USD') === currency);
  const rows=currencyTransactions.filter(t=>!t.excluded&&t.date.startsWith(month));
  const currencyCommitments = commitments.filter(c => (c.currency ?? 'USD') === currency);
  const results=currencyCommitments.map(c=>{const matching=rows.filter(t=>t.category===c.category&&t.amount<0&&(!c.merchant||t.merchant===c.merchant)); const actual=c.metric==='count'?matching.length:matching.reduce((s,t)=>s-t.amount,0); return {...c,actual,status:(actual<=c.target?'met':actual<c.baseline?'partly met':'missed') as 'met'|'partly met'|'missed'};});
  const income=goal.income??rows.filter(isIncome).reduce((s,t)=>s+t.amount,0); const spending=rows.filter(t=>t.amount<0).reduce((s,t)=>s-t.amount,0); const saved=income-spending;
  const start=currencyCommitments.map(c=>c.startedMonth).sort()[0]??month; const applicable=currencyTransactions.filter(t=>t.date.slice(0,7)>=start&&t.date.slice(0,7)<=month); const report=buildReport(applicable,goal); const cumulative=goal.startingSavings+report.monthly.reduce((s,m)=>s+m.saved,0);
  const projected=saved>0?addMonths(month,Math.ceil(Math.max(0,goal.amount-cumulative)/saved)):null;
  return {results,saved,cumulative,projected,adjustment:results.some(c=>c.status==='missed')?'Pick one missed commitment and lower the target by one purchase next month. A smaller, repeatable change still counts.':'Keep the same targets next month and check whether your savings stay consistent.'};
}
