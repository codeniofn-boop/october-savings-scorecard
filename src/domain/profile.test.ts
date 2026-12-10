import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from './engine';
import { cleanDescriptor, detectAreas, detectHabits, filterSuggestions, habitKinds, moneyProfileSchema, parseDescriptor, postalPrefix, roundCoordinates, sensitivePattern } from './profile';

let n = 0;
const tx = (description: string, date: string, amount = -1200, category: Category = 'groceries', merchant = description.split(' ')[0]?.toLowerCase() ?? 'x'): Transaction =>
  ({ id: `t${n++}`, date, merchant, description, amount, currency: 'CAD', category, excluded: false, sample: false });

describe('Descriptor parsing', () => {
  it('reads a trailing Canadian city and province after stripping store numbers', () => {
    expect(cleanDescriptor('SHELL C04211 ETOBICOKE ON')).toBe('SHELL ETOBICOKE ON');
    expect(parseDescriptor('SHELL C04211 ETOBICOKE ON')).toMatchObject({ city: 'Etobicoke', region: 'ON', country: 'ca', area: 'Etobicoke, ON' });
    expect(parseDescriptor('TIM HORTONS #2345 OAKVILLE ON')?.area).toBe('Oakville, ON');
    expect(parseDescriptor('POS PURCHASE NO FRILLS STORE 812 KELOWNA BC')?.area).toBe('Kelowna, BC');
  });

  it('reads US city and state codes, with or without a ZIP', () => {
    expect(parseDescriptor('TARGET T-1234 SEATTLE WA 98101')).toMatchObject({ area: 'Seattle, WA', country: 'us', postalPrefix: '981' });
    expect(parseDescriptor('WALGREENS #05123 SAN DIEGO CA')).toMatchObject({ area: 'San Diego, CA', country: 'us' });
  });

  it('handles city-only and postal-prefix forms', () => {
    expect(parseDescriptor('LOBLAWS TORONTO')?.area).toBe('Toronto');
    expect(parseDescriptor('FRESHCO M9W 1A1')).toMatchObject({ area: 'M9W area, ON', postalPrefix: 'M9W' });
    expect(parseDescriptor('METRO 455 TORONTO ON M5V 2T6')).toMatchObject({ area: 'Toronto, ON', postalPrefix: 'M5V' });
  });

  it('ignores online merchants and descriptors without a place', () => {
    expect(parseDescriptor('AMAZON.CA MARKETPLACE TORONTO ON')).toBeNull();
    expect(parseDescriptor('NETFLIX.COM 866-579-7172 ON')).toBeNull();
    expect(parseDescriptor('UBER EATS TORONTO ON')).toBeNull();
    expect(parseDescriptor('SPOTIFY P1234ABCD')).toBeNull();
    expect(parseDescriptor('GROCERY STORE')).toBeNull();
  });
});

describe('Area and trip detection', () => {
  const everyday = Array.from({ length: 12 }, (_, i) => tx(`NO FRILLS #${100 + i} ETOBICOKE ON`, `2026-07-${String(i * 2 + 1).padStart(2, '0')}`));
  const work = Array.from({ length: 4 }, (_, i) => tx(`STARBUCKS #${i} MISSISSAUGA ON`, `2026-0${7 + (i % 3)}-${String(i * 5 + 3).padStart(2, '0')}`, -600, 'dining'));
  const trip = [tx('SHELL 22 KELOWNA BC', '2026-08-10', -6000, 'transport'), tx('BOSTON PIZZA KELOWNA BC', '2026-08-11', -4500, 'dining'), tx('SAVE ON FOODS KELOWNA BC', '2026-08-13')];

  it('picks a weighted home area, a second area and a trip with purchase counts and confidence', () => {
    const result = detectAreas([...everyday, ...work, ...trip, tx('AMAZON.CA SEATTLE WA', '2026-07-04', -9000, 'shopping')]);
    expect(result.home).toEqual({ area: 'Etobicoke, ON', country: 'ca', purchases: 12, confidence: 'high' });
    expect(result.second).toMatchObject({ area: 'Mississauga, ON', purchases: 4 });
    expect(result.trips).toEqual([{ area: 'Kelowna, BC', start: '2026-08-10', end: '2026-08-13', purchases: 3, confidence: 'medium' }]);
  });

  it('weights everyday in-person spending above one-off and travel purchases', () => {
    const big = Array.from({ length: 3 }, (_, i) => tx(`IKEA BURLINGTON ON`, `2026-0${7 + i}-05`, -50000, 'shopping'));
    const groceries = Array.from({ length: 3 }, (_, i) => tx(`FOOD BASICS OAKVILLE ON`, `2026-0${7 + i}-06`));
    expect(detectAreas([...big, ...groceries]).home?.area).toBe('Oakville, ON');
  });
});

describe('Habits', () => {
  it('finds pay frequency, recurring charges and price increases with the transactions behind them', () => {
    const pay = ['2026-07-03', '2026-07-17', '2026-07-31', '2026-08-14'].map(d => tx('PAYROLL ACME', d, 250000, 'income', 'acme payroll'));
    const gym = [tx('GOODLIFE', '2026-07-05', -5000, 'subscriptions', 'goodlife'), tx('GOODLIFE', '2026-08-05', -5000, 'subscriptions', 'goodlife'), tx('GOODLIFE', '2026-09-05', -5500, 'subscriptions', 'goodlife')];
    const habits = detectHabits([...pay, ...gym], 'CAD');
    const payHabit = habits.find(h => h.kind === 'pay-schedule');
    expect(payHabit?.title).toBe('You’re paid every two weeks');
    expect(payHabit?.transactionIds).toEqual(pay.map(t => t.id));
    expect(habits.find(h => h.kind === 'recurring-charge')?.transactionIds).toHaveLength(3);
    expect(habits.find(h => h.kind === 'price-increase')?.detail).toBe('From $50 to $55.');
  });

  it('never produces findings about health, religion, sexuality or politics', () => {
    const sensitive = ['ST MARYS CHURCH', 'ISLAMIC CENTRE MOSQUE', 'PRIDE TORONTO', 'LIBERAL PARTY DONATION', 'SHOPPERS DRUG MART', 'DOWNTOWN DENTAL CLINIC', 'CANNABIS DISPENSARY']
      .flatMap(d => Array.from({ length: 7 }, (_, i) => tx(d, `2026-0${7 + (i % 3)}-${String(i + 1).padStart(2, '0')}`, -2000, 'other', d.toLowerCase())));
    const habits = detectHabits(sensitive, 'CAD');
    expect(habits.every(h => (habitKinds as readonly string[]).includes(h.kind))).toBe(true);
    expect(habits.filter(h => h.kind !== 'fixed-vs-flexible')).toEqual([]);
    for (const h of habits) expect(sensitivePattern.test(`${h.title} ${h.detail}`)).toBe(false);
    expect(moneyProfileSchema.safeParse({ homeArea: null, secondArea: null, trips: [], habits: [{ kind: 'repeat-merchant', title: 'Frequent stop: St Marys Church', detail: '', count: 7 }], answers: {}, roundedLocation: null }).success).toBe(false);
  });
});

describe('Quick-question answers', () => {
  const base = { category: 'transport' as Category, name: '', merchant: '' };
  const gas = { ...base, strategy: 'switch-store', merchant: 'shell', name: 'Shell', alternative: 'Costco Gas' };
  const uber = { ...base, strategy: 'switch-store', merchant: 'uber', name: 'Uber', alternative: 'transit' };
  const coffee = { ...base, category: 'dining' as Category, strategy: 'reduce', merchant: 'tim hortons', name: 'Tim Hortons' };
  const grocery = { ...base, category: 'groceries' as Category, strategy: 'switch-store', merchant: 'loblaws', name: 'Loblaws', alternative: 'No Frills' };

  it('drops gas swaps without a car and transit swaps when a pass is held', () => {
    expect(filterSuggestions([gas, uber], { transport: 'transit-pass' })).toEqual([]);
    expect(filterSuggestions([gas, uber], { transport: 'neither' })).toEqual([uber]);
    expect(filterSuggestions([gas, uber], { transport: 'both' })).toEqual([gas]);
    expect(filterSuggestions([gas, uber], {})).toEqual([gas, uber]);
  });

  it('respects things the user won’t give up and stores they can reach', () => {
    expect(filterSuggestions([coffee, grocery], { wontGiveUp: ['Tim Hortons'] })).toEqual([grocery]);
    expect(filterSuggestions([grocery], { reachableStores: ['FreshCo'] })).toEqual([]);
    expect(filterSuggestions([grocery], { reachableStores: ['no frills'] })).toEqual([grocery]);
  });

  it('keeps only an approximate postal prefix and rounds device location to about 1 km', () => {
    expect(postalPrefix('m9w 1a1')).toBe('M9W');
    expect(postalPrefix('98101')).toBe('981');
    expect(roundCoordinates(43.65321, -79.38318)).toEqual({ lat: 43.65, lon: -79.38 });
  });
});

describe('AI profile sharing', () => {
  it('sends only ticked fields and rejects a postal code as the area', async () => {
    const { withProfileShare, narrativeInputSchema } = await import('./narrative');
    const base = narrativeInputSchema.parse({ quarter: { first: '2026-07', last: '2026-09', currency: 'CAD' }, categoryTotals: [{ category: 'groceries', totalCents: 100, monthlyAverageCents: 33 }], merchantTotals: [], suggestions: [], spendingFlags: [], city: null, nearbyPlaces: [] });
    expect(withProfileShare(base, { homeArea: null, householdSize: null, transport: null }).profile).toBeUndefined();
    expect(withProfileShare(base, { homeArea: 'Etobicoke, ON', householdSize: null, transport: null }).profile).toEqual({ homeArea: 'Etobicoke, ON', householdSize: null, transport: null });
    expect(withProfileShare(base, { homeArea: 'M9W 1A1', householdSize: 2, transport: null }).profile?.homeArea).toBeNull();
    expect(JSON.stringify(withProfileShare(base, { homeArea: 'Etobicoke, ON', householdSize: 2, transport: 'car' }))).not.toMatch(/lat|lon|postal/);
  });
});

describe('Money profile fixes', () => {
  it('keeps two-word cities like North York, East York and St Catharines', () => {
    expect(parseDescriptor('PIZZA PIZZA 123 NORTH YORK ON')?.area).toBe('North York, ON');
    expect(parseDescriptor('NO FRILLS 455 EAST YORK ON')?.area).toBe('East York, ON');
    expect(parseDescriptor('SHELL 22 ST CATHARINES ON')?.area).toBe('St Catharines, ON');
    expect(parseDescriptor('METRO 88 PORT HOPE ON')?.area).toBe('Port Hope, ON');
  });

  it('treats a postal-prefix-only area as a postal code for the AI', async () => {
    const { isPostalArea } = await import('./profile');
    const { withProfileShare, narrativeInputSchema } = await import('./narrative');
    expect(isPostalArea('M9B area, ON')).toBe(true);
    expect(isPostalArea('981 area')).toBe(true);
    expect(isPostalArea('North York, ON')).toBe(false);
    const base = narrativeInputSchema.parse({ quarter: { first: '2026-07', last: '2026-09', currency: 'CAD' }, categoryTotals: [{ category: 'groceries', totalCents: 100, monthlyAverageCents: 33 }], merchantTotals: [], suggestions: [], spendingFlags: [], city: null, nearbyPlaces: [] });
    expect(narrativeInputSchema.safeParse({ ...base, profile: { homeArea: 'M9B area, ON', householdSize: null, transport: null } }).success).toBe(false);
    expect(withProfileShare(base, { homeArea: '981 area', householdSize: 2, transport: null }).profile?.homeArea).toBeNull();
  });

  it('flags Netflix price rise, Spotify duplicate and after-payday spending in the sample', async () => {
    const { readFileSync } = await import('node:fs');
    const { parseCSV } = await import('./engine');
    const rows = [7, 8, 9].flatMap(m => parseCSV(readFileSync(`public/samples/2026-${m}-signed.csv`, 'utf8'), undefined, true, 'CAD').transactions);
    const habits = detectHabits(rows, 'CAD').map(h => h.title);
    expect(habits).toContain('Price went up: Netflix');
    expect(habits).toContain('Possible duplicate charge: Spotify');
    expect(habits).toContain('Spending picks up right after payday');
  });
});

describe('Small profile fixes',()=>{
  it('reads Port Credit as a place, not card wording',()=>{
    expect(parseDescriptor('METRO 55 PORT CREDIT ON')?.area).toBe('Port Credit, ON');
    expect(cleanDescriptor('VISA CREDIT SHELL TORONTO ON')).not.toMatch(/CREDIT/);
  });
  it('does not list a bank fee as a recurring charge',()=>{
    const fees=['2026-07-03','2026-08-03','2026-09-03'].map(d=>tx('BANK LATE FEE',d,-2500,'fees','bank late fee'));
    const habits=detectHabits(fees,'CAD');
    expect(habits.some(h=>h.kind==='recurring-charge')).toBe(false);
    expect(habits.some(h=>h.kind==='fees')).toBe(true);
  });
  it('leaves rent out of after-payday spending',()=>{
    const rows=[
      tx('PAYROLL','2026-07-01',300000,'income','payroll'), tx('PAYROLL','2026-08-01',300000,'income','payroll'), tx('PAYROLL','2026-09-01',300000,'income','payroll'),
      tx('RENT','2026-07-01',-145000,'housing','rent'), tx('RENT','2026-08-01',-145000,'housing','rent'), tx('RENT','2026-09-01',-145000,'housing','rent'),
      ...['07','08','09'].flatMap(m=>['08','15','22','29'].map(d=>tx('CAFE',`2026-${m}-${d}`,-1000,'dining','cafe'))),
    ];
    expect(detectHabits(rows,'CAD').some(h=>h.kind==='after-payday')).toBe(false);
  });
});

describe('Guessed towns need more than one store',()=>{
  it('does not read "THE CORNER CO" as Corner, Colorado',()=>{
    const rows=['2026-07-02','2026-07-09','2026-07-16','2026-07-23','2026-08-06'].map(d=>tx('THE CORNER CO',d,-900,'dining','the corner'));
    const toronto=['2026-07-03','2026-07-10'].map(d=>tx('METRO 55 TORONTO ON',d,-4000,'groceries','metro'));
    expect(detectAreas([...rows,...toronto]).home?.area).toBe('Toronto, ON');
  });
  it('still accepts an unlisted town seen behind two different stores',()=>{
    const rows=[tx('ESSO GANANOQUE ON','2026-07-02',-5000,'transport','esso'),tx('FOODLAND GANANOQUE ON','2026-07-03',-3000,'groceries','foodland'),tx('ESSO GANANOQUE ON','2026-07-20',-5000,'transport','esso')];
    expect(detectAreas(rows).home?.area).toBe('Gananoque, ON');
  });
  it('knows more Canadian places',()=>{
    expect(parseDescriptor('SOBEYS 123 PETERBOROUGH ON')?.known).toBe(true);
    expect(parseDescriptor('BAKERY CORNER CO')?.known).toBe(false);
  });
});
