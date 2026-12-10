import { z } from 'zod';
import { fixedCategories, maskSensitive, money, type Category, type Currency, type Transaction } from './engine';
import type { NearbyPlace } from './location';
import { storeName } from './narrative-grounding';
import { afterPaydaySpending } from './payday';

// Everything here runs on the device from statement rows; only the summary types below may be saved.
export type Confidence = 'high' | 'medium' | 'low';
export type Country = 'ca' | 'us';
export interface ParsedLocation { city: string | null; region: string | null; country: Country | null; postalPrefix: string | null; area: string }
export interface AreaGuess { area: string; country: Country | null; purchases: number; confidence: Confidence }
export interface TripGuess { area: string; start: string; end: string; purchases: number; confidence: Confidence }
export interface AreaDetection { home: AreaGuess | null; second: AreaGuess | null; trips: TripGuess[] }

const provinces = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
const states = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const fsaProvince: Record<string, string> = { A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC', K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON', R: 'MB', S: 'SK', T: 'AB', V: 'BC', X: 'NT', Y: 'YT' };
// Multi-word and city-only descriptors need a known name; single words before a region code do not.
const knownCities = ['Quebec City', 'Niagara Falls', 'St Catharines', 'St Johns', 'Thunder Bay', 'Red Deer', 'Prince George', 'North Vancouver', 'West Vancouver', 'Richmond Hill', 'North York', 'East York', 'Ajax', 'Pickering', 'Whitby', 'Milton', 'Newmarket', 'Aurora', 'Stoney Creek', 'New York', 'Los Angeles', 'San Francisco', 'San Diego', 'San Jose', 'Las Vegas', 'Salt Lake City', 'Kansas City', 'New Orleans',
  'Toronto', 'Etobicoke', 'Scarborough', 'Oakville', 'Burlington', 'Ottawa', 'Montreal', 'Laval', 'Vancouver', 'Calgary', 'Edmonton', 'Winnipeg', 'Halifax', 'Victoria', 'Saskatoon', 'Regina', 'Hamilton', 'Mississauga', 'Brampton', 'Markham', 'Vaughan', 'Kitchener', 'Waterloo', 'Guelph', 'London', 'Windsor', 'Kelowna', 'Surrey', 'Burnaby', 'Richmond', 'Gatineau', 'Kingston', 'Barrie', 'Oshawa',
  'Seattle', 'Chicago', 'Boston', 'Portland', 'Austin', 'Denver', 'Miami', 'Houston', 'Dallas', 'Phoenix', 'Atlanta', 'Philadelphia', 'Detroit', 'Minneapolis', 'Buffalo'];
const cityPrefixes = new Set(['NORTH', 'SOUTH', 'EAST', 'WEST', 'NEW', 'PORT', 'FORT', 'MOUNT', 'ST', 'STE', 'LAKE']);
export const isPostalArea = (area: string) => /^(?:[A-Z]\d[A-Z]|\d{3}) area\b/i.test(area.trim());
const noiseWords = /\b(?:POS|PURCHASE|DEBIT|CREDIT|VISA|MC|MASTERCARD|INTERAC|CONTACTLESS|TAP|CHIP|APPLE PAY|GOOGLE PAY|RETAIL|PRE-?AUTH|RECURRING|IDP|FPOS|OPOS|CARD)\b/g;
const genericWords = new Set(['STORE', 'GAS', 'MARKET', 'BAR', 'CAFE', 'FOODS', 'FOOD', 'INC', 'LTD', 'CO', 'THE', 'AND', 'STATION', 'PHARMACY', 'SUPERMARKET']);
const onlinePattern = /www\.|\.com\b|\.ca\b|\.net\b|https?:|\bonline\b|\bamazon\b|\bamzn\b|\bnetflix\b|\bspotify\b|\bpaypal\b|\bgoogle\b|\bapple\b|\buber ?eats\b|\bdoordash\b|\bskip ?the ?dishes\b|\baudible\b|\bdisney\b|\bsteam\b|\bpatreon\b|\bshopify\b|\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b/i;
const fuelPattern = /\b(shell|esso|petro|petro-canada|husky|pioneer|ultramar|chevron|mobil|exxon|sunoco|circle k|gas|fuel|costco gas)\b/i;
const title = (value: string) => value.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
const label = (city: string | null, region: string | null, prefix: string | null) => city ? (region ? `${title(city)}, ${region}` : title(city)) : prefix ? (region ? `${prefix} area, ${region}` : `${prefix} area`) : '';

export function cleanDescriptor(description: string) {
  return maskSensitive(description).toUpperCase()
    .replace(/\[MASKED\]/g, ' ').replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ').replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ')
    .replace(noiseWords, ' ').replace(/#\s*[A-Z]?\d+/g, ' ').replace(/\b(?:STORE|STR|STN|NO|LOC)\s*\d+\b/g, ' ')
    .replace(/\b[A-Z]{0,3}\d{3,}[A-Z]?\b/g, ' ').replace(/[*_~|]/g, ' ').replace(/\s+/g, ' ').trim();
}

export const isOnline = (description: string) => onlinePattern.test(description);

export function parseDescriptor(description: string): ParsedLocation | null {
  if (isOnline(description)) return null;
  let text = maskSensitive(description).toUpperCase().replace(/\s+/g, ' ').trim();
  let postalPrefix: string | null = null;
  let postalCountry: Country | null = null;
  const caPostal = text.match(/\b([ABCEGHJ-NPRSTVXY]\d[A-Z])(?: ?\d[A-Z]\d)?$/);
  const zip = text.match(/\b(\d{3})\d{2}(?:-\d{4})?$/);
  if (caPostal?.[1]) { postalPrefix = caPostal[1]; postalCountry = 'ca'; text = text.slice(0, caPostal.index).trim(); }
  else if (zip?.[1] && /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?$/.test(text)) { postalPrefix = zip[1]; postalCountry = 'us'; text = text.slice(0, zip.index).trim(); }
  const tokens = cleanDescriptor(text).split(' ').filter(Boolean);
  const last = tokens.at(-1) ?? '';
  let region: string | null = null;
  let country: Country | null = postalCountry;
  if (tokens.length >= 2 && (provinces.includes(last) || states.includes(last))) {
    region = last; country = provinces.includes(last) && !(states.includes(last) && postalCountry === 'us') ? 'ca' : 'us';
    if (postalCountry) country = postalCountry;
    tokens.pop();
  }
  const joined = ` ${tokens.join(' ')} `;
  const known = knownCities.filter(city => joined.endsWith(` ${city.toUpperCase()} `)).sort((a, b) => b.length - a.length)[0];
  let city: string | null = known ?? null;
  // "PIZZA PIZZA 123 NORTH YORK ON": keep a directional/descriptive first word with the city.
  if (known && !known.includes(' ') && region && tokens.length >= 3 && cityPrefixes.has(tokens.at(-2) ?? '')) city = `${tokens.at(-2)} ${known}`;
  if (!city && region && tokens.length >= 2) {
    const word = tokens.at(-1) ?? '';
    if (/^[A-Z][A-Z'-]{2,}$/.test(word) && !genericWords.has(word)) {
      const before = tokens.at(-2) ?? '';
      city = tokens.length >= 3 && cityPrefixes.has(before) ? `${before} ${word}` : word;
    }
  }
  if (!region && postalPrefix && postalCountry === 'ca') region = fsaProvince[postalPrefix[0] ?? ''] ?? null;
  if (!city && !postalPrefix) return null;
  if (!region && !postalPrefix && !known) return null;
  return { city: city ? title(city) : null, region, country, postalPrefix, area: label(city, region, postalPrefix) };
}

function weightFor(t: Transaction) {
  if (t.category === 'travel') return 0.5;
  if (-t.amount >= 30000) return 0.5;
  if (t.category === 'groceries' || t.category === 'health') return 3;
  if (t.category === 'transport' && fuelPattern.test(t.description)) return 3;
  if (t.category === 'dining' && -t.amount <= 1500) return 3;
  return 1;
}
const placeCategories: Category[] = ['groceries', 'dining', 'transport', 'shopping', 'health', 'entertainment', 'travel', 'other'];
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export function detectAreas(transactions: Transaction[]): AreaDetection {
  const areas = new Map<string, { country: Country | null; weight: number; dates: string[] }>();
  for (const t of transactions) {
    if (t.amount >= 0 || t.excluded || !placeCategories.includes(t.category)) continue;
    const parsed = parseDescriptor(t.description);
    if (!parsed?.area) continue;
    const entry = areas.get(parsed.area) ?? { country: parsed.country, weight: 0, dates: [] };
    entry.weight += weightFor(t); entry.dates.push(t.date); areas.set(parsed.area, entry);
  }
  // Fold city-only matches into the same city with a region code.
  for (const [area, value] of [...areas]) {
    if (area.includes(',')) continue;
    const target = [...areas.entries()].filter(([other]) => other.startsWith(`${area}, `)).sort((a, b) => b[1].weight - a[1].weight)[0];
    if (!target) continue;
    target[1].weight += value.weight; target[1].dates.push(...value.dates); areas.delete(area);
  }
  const ranked = [...areas.entries()].map(([area, value]) => ({ area, ...value, dates: [...value.dates].sort() }))
    .sort((a, b) => b.weight - a.weight || b.dates.length - a.dates.length || a.area.localeCompare(b.area));
  const eligible = ranked.filter(item => item.dates.length >= 2);
  const tied = eligible[1] && eligible[0] && eligible[1].weight === eligible[0].weight && eligible[1].dates.length === eligible[0].dates.length;
  const top = tied ? undefined : eligible[0];
  const total = ranked.reduce((sum, item) => sum + item.weight, 0);
  const home: AreaGuess | null = top ? { area: top.area, country: top.country, purchases: top.dates.length,
    confidence: top.dates.length >= 10 && top.weight / total >= 0.5 ? 'high' : top.dates.length >= 4 ? 'medium' : 'low' } : null;
  const trips: TripGuess[] = [];
  let second: AreaGuess | null = null;
  for (const item of ranked) {
    if (!top || item.area === top.area || item.dates.length < 2) continue;
    const start = item.dates[0] ?? '', end = item.dates.at(-1) ?? '';
    if (days(start, end) <= 6) trips.push({ area: item.area, start, end, purchases: item.dates.length, confidence: item.dates.length >= 4 ? 'high' : 'medium' });
    else if (!second && item.dates.length >= 3 && top && item.weight >= top.weight * 0.15) second = { area: item.area, country: item.country, purchases: item.dates.length, confidence: item.dates.length >= 8 ? 'medium' : 'low' };
  }
  return { home, second, trips: trips.sort((a, b) => a.start.localeCompare(b.start)) };
}

export const roundCoordinates = (lat: number, lon: number) => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });

// Habits: fixed finding kinds only. Health, religious, political, sexuality-related and other sensitive merchants are never examined.
export const habitKinds = ['pay-schedule', 'fixed-vs-flexible', 'recurring-charge', 'price-increase', 'duplicate-charge', 'after-payday', 'late-night', 'weekend', 'repeat-merchant', 'fees'] as const;
export type HabitKind = typeof habitKinds[number];
export interface Habit { id: string; kind: HabitKind; title: string; detail: string; transactionIds: string[] }
export const sensitivePattern = /church|mosque|synagogue|temple|parish|diocese|ministr|gurdwara|mandir|clinic|hospital|medical|doctor|dental|dentist|physio|therap|counsel|psych|fertility|pharma|drug ?mart|rexall|walgreens|\bcvs\b|planned parenthood|pride|lgbt|\bgay\b|queer|campaign|political|\bparty\b|liberal|conservative|\bndp\b|democrat|republican|union dues|cannabis|dispensary|rehab|\baa\b|weight ?watchers/i;
export const isSensitive = (t: Pick<Transaction, 'merchant' | 'description' | 'category'>) => t.category === 'health' || sensitivePattern.test(`${t.merchant} ${t.description}`);
const median = (values: number[]) => { const s = [...values].sort((a, b) => a - b); return s.length ? (s[Math.floor((s.length - 1) / 2)] ?? 0) : 0; };

export function detectHabits(all: Transaction[], currency: Currency): Habit[] {
  const rows = all.filter(t => t.currency === currency && !t.excluded && !isSensitive(t));
  const spending = rows.filter(t => t.amount < 0 && t.category !== 'income');
  const flexible = spending.filter(t => !fixedCategories.includes(t.category));
  const habits: Habit[] = [];
  const deposits = rows.filter(t => t.amount > 0 && t.category === 'income');
  const bySource = new Map<string, Transaction[]>();
  for (const t of deposits) bySource.set(t.merchant, [...(bySource.get(t.merchant) ?? []), t]);
  const pay = [...bySource.values()].filter(group => group.length >= 2).sort((a, b) => b.length - a.length)[0];
  const payDates = (pay ?? []).map(t => t.date).sort();
  if (pay && payDates.length >= 2) {
    const gap = median(payDates.slice(1).map((d, i) => days(payDates[i] ?? d, d)));
    const monthDays = new Set(payDates.map(d => Number(d.slice(8))));
    const frequency = gap <= 8 ? 'weekly' : gap <= 17 ? ([...monthDays].every(d => d <= 2 || (d >= 14 && d <= 16) || d >= 28) && monthDays.size <= 4 ? 'twice a month' : 'every two weeks') : gap <= 35 ? 'monthly' : 'irregularly';
    habits.push({ id: 'pay-schedule', kind: 'pay-schedule', title: `You’re paid ${frequency}`, detail: `${payDates.length} deposits, most recently on ${payDates.at(-1)}.`, transactionIds: pay.map(t => t.id) });
  }
  const fixedRows = spending.filter(t => fixedCategories.includes(t.category));
  const fixedTotal = fixedRows.reduce((s, t) => s - t.amount, 0), flexibleTotal = flexible.reduce((s, t) => s - t.amount, 0);
  if (spending.length) habits.push({ id: 'fixed-vs-flexible', kind: 'fixed-vs-flexible', title: 'Fixed versus flexible spending', detail: `${money(fixedTotal, currency)} in fixed bills and ${money(flexibleTotal, currency)} in flexible spending.`, transactionIds: fixedRows.map(t => t.id) });
  const byMerchant = new Map<string, Transaction[]>();
  for (const t of spending) byMerchant.set(t.merchant, [...(byMerchant.get(t.merchant) ?? []), t]);
  for (const [merchant, group] of byMerchant) {
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    const months = new Set(sorted.map(t => t.date.slice(0, 7)));
    const amounts = sorted.map(t => -t.amount), mid = median(amounts);
    const perMonth = new Map<string, Transaction[]>();
    for (const t of sorted) perMonth.set(t.date.slice(0, 7), [...(perMonth.get(t.date.slice(0, 7)) ?? []), t]);
    const doubled = [...perMonth.values()].filter(g => g.length === 2);
    // One charge per month (a single doubled month is a possible duplicate), with all but the latest amount steady.
    const monthly = [...perMonth.values()].map(g => g[0]!);
    const monthlyAmounts = monthly.map(t => -t.amount);
    const earlier = monthlyAmounts.slice(0, -1), earlyMid = median(earlier);
    const steady = months.size >= 3 && doubled.length <= 1 && [...perMonth.values()].every(g => g.length <= 2)
      && Math.max(...earlier) - Math.min(...earlier) <= Math.max(earlyMid * 0.05, 50);
    if (steady) {
      const first = monthlyAmounts[0] ?? 0, last = monthlyAmounts.at(-1) ?? 0;
      habits.push({ id: `recurring-charge:${merchant}`, kind: 'recurring-charge', title: `Recurring charge: ${storeName(merchant)}`, detail: `About ${money(earlyMid, currency)} a month across ${months.size} months.`, transactionIds: sorted.map(t => t.id) });
      if (last - first >= 50 && last > first * 1.01) habits.push({ id: `price-increase:${merchant}`, kind: 'price-increase', title: `Price went up: ${storeName(merchant)}`, detail: `From ${money(first, currency)} to ${money(last, currency)}.`, transactionIds: [monthly[0]?.id ?? '', monthly.at(-1)?.id ?? ''].filter(Boolean) });
      for (const pair of doubled) if (Math.abs(pair[0]!.amount - pair[1]!.amount) <= 50) habits.push({ id: `duplicate-charge:${merchant}:${pair[0]!.date.slice(0, 7)}`, kind: 'duplicate-charge', title: `Possible duplicate charge: ${storeName(merchant)}`, detail: `Charged twice in ${pair[0]!.date.slice(0, 7)} (${pair.map(t => t.date).join(' and ')}).`, transactionIds: pair.map(t => t.id) });
    } else if (sorted.length >= 6 && !fixedCategories.includes(sorted[0]?.category ?? 'other')) {
      habits.push({ id: `repeat-merchant:${merchant}`, kind: 'repeat-merchant', title: `Frequent stop: ${storeName(merchant)}`, detail: `${sorted.length} purchases totalling ${money(amounts.reduce((a, b) => a + b, 0), currency)}.`, transactionIds: sorted.map(t => t.id) });
    }
  }
  if (payDates.length >= 1 && spending.length) {
    const monthsSeen = rows.map(t => t.date.slice(0, 7)).sort();
    const payday = afterPaydaySpending(rows, monthsSeen[0] ?? '', monthsSeen.at(-1) ?? '');
    if (payday && payday.excess > 0) habits.push({ id: 'after-payday', kind: 'after-payday', title: 'Spending picks up right after payday', detail: `${money(payday.windowSpending, currency)} was spent in the first five days after deposits, more than an even daily pace.`, transactionIds: payday.transactionIds });
  }
  const late = flexible.filter(t => { const m = t.description.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/); const h = Number(m?.[1] ?? -1); return h >= 22 || (h >= 0 && h < 4 && m !== null); });
  if (late.length >= 3) habits.push({ id: 'late-night', kind: 'late-night', title: 'Late-night purchases', detail: `${late.length} purchases with a statement time between 10 pm and 4 am.`, transactionIds: late.map(t => t.id) });
  const weekend = flexible.filter(t => [0, 6].includes(new Date(`${t.date}T12:00:00Z`).getUTCDay()));
  const weekendTotal = weekend.reduce((s, t) => s - t.amount, 0);
  if (weekend.length >= 5 && flexibleTotal > 0 && weekendTotal / flexibleTotal >= 0.45) habits.push({ id: 'weekend', kind: 'weekend', title: 'Weekends carry much of your flexible spending', detail: `${money(weekendTotal, currency)} of ${money(flexibleTotal, currency)} happened on Saturdays and Sundays.`, transactionIds: weekend.map(t => t.id) });
  const fees = spending.filter(t => t.category === 'fees');
  if (fees.length) habits.push({ id: 'fees', kind: 'fees', title: 'Bank and card fees', detail: `${fees.length} fees totalling ${money(fees.reduce((s, t) => s - t.amount, 0), currency)}.`, transactionIds: fees.map(t => t.id) });
  return habits;
}

// Quick questions: all optional.
export const transportOptions = ['car', 'transit-pass', 'both', 'neither'] as const;
export const answersSchema = z.object({
  householdSize: z.number().int().min(1).max(12).optional(),
  transport: z.enum(transportOptions).optional(),
  postalPrefix: z.string().regex(/^(?:[A-Z]\d[A-Z]|\d{3})$/).optional(),
  reachableStores: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  wontGiveUp: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
}).strict();
export type ProfileAnswers = z.infer<typeof answersSchema>;
export const postalPrefix = (value: string) => { const v = value.toUpperCase().replace(/\s/g, ''); return /^[A-Z]\d[A-Z]/.test(v) ? v.slice(0, 3) : /^\d{3}/.test(v) ? v.slice(0, 3) : null; };

const areaName = z.string().trim().min(1).max(120).refine(v => !/@|\d{4,}/.test(v));
export const moneyProfileSchema = z.object({
  homeArea: areaName.nullable(),
  secondArea: areaName.nullable(),
  trips: z.array(z.object({ area: areaName, start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), purchases: z.number().int().positive() }).strict()).max(20),
  habits: z.array(z.object({ kind: z.enum(habitKinds), title: z.string().max(160).refine(v => !sensitivePattern.test(v)), detail: z.string().max(300), count: z.number().int().nonnegative() }).strict()).max(40),
  answers: answersSchema,
  roundedLocation: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict().nullable(),
}).strict();
export type MoneyProfile = z.infer<typeof moneyProfileSchema>;
export const emptyProfile: MoneyProfile = { homeArea: null, secondArea: null, trips: [], habits: [], answers: {}, roundedLocation: null };
export const habitSummary = (habits: Habit[]): MoneyProfile['habits'] => habits.map(h => ({ kind: h.kind, title: h.title, detail: h.detail, count: h.transactionIds.length }));
export const countryForArea = (area: string): Country => states.includes(area.slice(-2)) && !provinces.includes(area.slice(-2)) ? 'us' : 'ca';

// Filtering uses answers only to remove swaps that cannot apply.
const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
interface Swappable { strategy: string; category: Category; merchant: string; name: string; alternative?: string }
export function filterSuggestions<T extends Swappable>(suggestions: T[], answers: ProfileAnswers): T[] {
  const noCar = answers.transport === 'transit-pass' || answers.transport === 'neither';
  const hasPass = answers.transport === 'transit-pass' || answers.transport === 'both';
  const keep = (answers.wontGiveUp ?? []).map(norm).filter(Boolean);
  const reachable = (answers.reachableStores ?? []).map(norm).filter(Boolean);
  return suggestions.filter(s => {
    const alt = norm(s.alternative ?? '');
    const gas = s.category === 'transport' && (fuelPattern.test(`${s.merchant} ${s.name}`) || /gas|fuel/.test(alt));
    if (noCar && gas) return false;
    if (hasPass && alt === 'transit') return false;
    if ((s.strategy === 'cancel' || s.strategy === 'reduce') && keep.some(k => norm(`${s.merchant} ${s.name}`).includes(k))) return false;
    if (s.strategy === 'switch-store' && alt && reachable.length && !reachable.some(r => alt.includes(r) || r.includes(alt))) return false;
    return true;
  });
}
export const filterPlaces = (places: NearbyPlace[], answers: ProfileAnswers) => answers.transport === 'transit-pass' || answers.transport === 'neither' ? places.filter(p => p.kind !== 'gas') : places;
