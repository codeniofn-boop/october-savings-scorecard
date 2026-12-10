import { describe, expect, it } from 'vitest';
import { alternativesFor, areaFromAddress, defaultLocationCountry, detectUsualCity, distanceKm, gasSavings, isUsuallyCheaper, overpassQuery, placesFromMap, type MapElement } from './location';

describe('Optional location', () => {
  it('defaults to Canada independently of the report currency', () => {
    expect(defaultLocationCountry).toBe('ca');
  });

  const tx = (description: string, amount = -1000, i = 0) => ({ id: `${description}-${i}`, date: `2026-07-${String(i % 28 + 1).padStart(2, '0')}`, merchant: description.toLowerCase(), description, amount, currency: 'CAD' as const, category: 'groceries' as const, excluded: false, sample: false });
  it('detects the usual area only from repeated spending descriptions', () => {
    const rows = ['LOBLAWS TORONTO ON', 'SHELL TORONTO', 'FITNESS OTTAWA'].map((d, i) => tx(d, -1000, i * 9));
    expect(detectUsualCity(rows)).toEqual({ city: 'Toronto, ON', matches: 2, confidence: 'low' });
    expect(detectUsualCity(rows.slice(1))).toBeNull();
    expect(detectUsualCity([...rows, { ...tx('PAYROLL OTTAWA', 500000, 3), category: 'income' as const }])).toEqual({ city: 'Toronto, ON', matches: 2, confidence: 'low' });
  });

  it('does not invent a city when descriptions are ambiguous or tied', () => {
    const rows = ['TORONTO', 'TORONTO', 'OTTAWA', 'OTTAWA'].map((d, i) => tx(d, -1000, i * 9));
    expect(detectUsualCity(rows)).toBeNull();
    expect(detectUsualCity([tx('GROCERY STORE')])).toBeNull();
  });

  it('calculates straight-line distance, not a driving route', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.194927, 6);
    expect(distanceKm({ lat: 43, lon: -79 }, { lat: 43, lon: -79 })).toBe(0);
  });

  it('lists only named map records with valid nearby geometry and map links', () => {
    const elements: MapElement[] = [
      { type: 'node', id: 1, lat: 43, lon: -79, tags: { name: 'Real Grocery', shop: 'supermarket' } },
      { type: 'node', id: 2, lat: 43, lon: -79, tags: { amenity: 'fuel' } },
      { type: 'node', id: 3, lat: 48, lon: -79, tags: { name: 'Far Gas', amenity: 'fuel' } },
      { type: 'node', id: 4, tags: { name: 'Missing geometry', leisure: 'fitness_centre' } },
      { type: 'way', id: 7, center: { lat: 43.001, lon: -79.001 }, tags: { name: 'Mapped Gym', leisure: 'fitness_centre' } },
      { type: 'relation', id: 8, center: { lat: 43.002, lon: -79.001 }, tags: { name: 'Mapped Pharmacy', amenity: 'pharmacy' } },
    ];
    const places = placesFromMap(elements, { lat: 43, lon: -79 });
    expect(places.map(p => p.name)).toEqual(['Real Grocery', 'Mapped Gym', 'Mapped Pharmacy']);
    expect(places[0]?.url).toBe('https://www.openstreetmap.org/node/1');
    expect(places[1]?.url).toBe('https://www.openstreetmap.org/way/7');
    expect(places[2]?.url).toBe('https://www.openstreetmap.org/relation/8');
    expect(places[1]?.lat).toBe(43.001);
    expect(placesFromMap([], { lat: 43, lon: -79 })).toEqual([]);
  });

  it('uses a 3 km radius for stores and 5 km for gas stations', () => {
    const places = placesFromMap([
      { type: 'node', id: 1, lat: 43.04, lon: -79, tags: { name: 'Four Kilometre Gas', amenity: 'fuel' } },
      { type: 'node', id: 2, lat: 43.04, lon: -79, tags: { name: 'Four Kilometre Grocer', shop: 'supermarket' } },
      { type: 'node', id: 3, lat: 43.05, lon: -79, tags: { name: 'Six Kilometre Gas', amenity: 'fuel' } },
    ], { lat: 43, lon: -79 });
    expect(places.map(place => place.name)).toEqual(['Four Kilometre Gas']);
  });

  it.each([
    ['groceries', '["shop"~"^(supermarket|grocery)$"]', 3000, 1],
    ['gas', '["amenity"="fuel"]', 5000, 1],
    ['gym', '["leisure"="fitness_centre"]', 3000, 2],
    ['coffee', '["amenity"="cafe"]', 3000, 1],
    ['pharmacy', '["amenity"="pharmacy"]', 3000, 1],
  ] as const)('queries only the selected %s type with building-aware output', (kind, tag, radius, count) => {
    const query = overpassQuery({ lat: 43.6532, lon: -79.3832 }, kind);
    expect(query.match(/nwr\(around:/g)).toHaveLength(count);
    expect(query.match(new RegExp(`around:${radius},43\\.6532,-79\\.3832`, 'g'))).toHaveLength(count);
    expect(query).toContain(tag);
    expect(query).toContain('[timeout:40]');
    expect(query.endsWith(');out center;')).toBe(true);
    if (kind !== 'gas') expect(query).not.toContain('fuel');
    if (kind !== 'groceries') expect(query).not.toContain('supermarket');
    if (kind === 'gym') expect(query).toContain('["sport"="fitness"]');
  });

  it('deducts extra round-trip driving fuel from gas savings using entered prices', () => {
    expect(gasSavings({ currentPriceCents: 170, alternativePriceCents: 160, litresMonthly: 200, tripsMonthly: 4, extraRoundTripKm: 10, litresPer100Km: 8 })).toEqual({ grossMonthly: 2000, extraDrivingMonthly: 512, netMonthly: 1488, netYearly: 17856 });
  });

  it('keeps negative net savings visible instead of recommending a costly detour', () => {
    expect(gasSavings({ currentPriceCents: 170, alternativePriceCents: 169, litresMonthly: 100, tripsMonthly: 4, extraRoundTripKm: 20, litresPer100Km: 10 })).toEqual({ grossMonthly: 100, extraDrivingMonthly: 1352, netMonthly: -1252, netYearly: -15024 });
    expect(gasSavings({ currentPriceCents: NaN, alternativePriceCents: 160, litresMonthly: 200, tripsMonthly: 4, extraRoundTripKm: 10, litresPer100Km: 8 })).toBeNull();
  });

  it('marks only known swap-table matches as usually cheaper and lists them first', () => {
    const places = placesFromMap([
      { type: 'node', id: 1, lat: 43, lon: -79, tags: { name: 'Neighbourhood Market', shop: 'supermarket' } },
      { type: 'node', id: 2, lat: 43.01, lon: -79, tags: { name: 'No Frills', shop: 'supermarket' } },
      { type: 'node', id: 3, lat: 43.011, lon: -79, tags: { name: 'FreshCo', shop: 'supermarket' } },
      { type: 'node', id: 4, lat: 43.012, lon: -79, tags: { name: 'Food Basics', shop: 'supermarket' } },
      { type: 'node', id: 5, lat: 43.02, lon: -79, tags: { name: 'Costco Gas', amenity: 'fuel' } },
      { type: 'node', id: 6, lat: 43, lon: -79, tags: { name: 'Local Fuel', amenity: 'fuel' } },
    ], { lat: 43, lon: -79 });
    expect(places.map(place => place.name)).toEqual(['No Frills', 'FreshCo', 'Food Basics', 'Costco Gas', 'Neighbourhood Market', 'Local Fuel']);
    expect(places.find(place => place.name === 'Neighbourhood Market')?.usuallyCheaper).toBe(false);
    expect(places.find(place => place.name === 'Local Fuel')?.usuallyCheaper).toBe(false);
    expect(isUsuallyCheaper('Costco', 'groceries')).toBe(false);
    expect(isUsuallyCheaper('Costco Gasoline', 'gas')).toBe(true);
  });

  it('excludes the current merchant and unrelated place kinds from switch suggestions', () => {
    const places = placesFromMap([
      { type: 'node', id: 1, lat: 43, lon: -79, tags: { name: 'Loblaws', shop: 'supermarket' } },
      { type: 'node', id: 2, lat: 43, lon: -79, tags: { name: 'No Frills', shop: 'supermarket' } },
      { type: 'node', id: 3, lat: 43, lon: -79, tags: { name: 'Shell', amenity: 'fuel' } },
    ], { lat: 43, lon: -79 });
    expect(alternativesFor(places, 'groceries', 'loblaws toronto', 'LOBLAWS').map(p => p.name)).toEqual(['No Frills']);
    expect(alternativesFor(places, 'utilities', 'rogers', 'Rogers')).toEqual([]);
  });
});

describe('Naming the rounded device location',()=>{
  it('gives a town and province or state code',()=>{
    expect(areaFromAddress({ city:'Toronto', state:'Ontario', 'ISO3166-2-lvl4':'CA-ON', country_code:'ca' })).toBe('Toronto, ON');
    expect(areaFromAddress({ town:'Oakville', 'ISO3166-2-lvl4':'CA-ON', country_code:'ca' })).toBe('Oakville, ON');
    expect(areaFromAddress({ city:'Seattle', 'ISO3166-2-lvl4':'US-WA', country_code:'us' })).toBe('Seattle, WA');
    expect(areaFromAddress({ municipality:'City of Mississauga', 'ISO3166-2-lvl4':'CA-ON', country_code:'ca' })).toBe('Mississauga, ON');
  });
  it('never returns streets, postal codes or places outside Canada and the US',()=>{
    expect(areaFromAddress({ city:'London', country_code:'gb' })).toBeNull();
    expect(areaFromAddress({ state:'Ontario', 'ISO3166-2-lvl4':'CA-ON', country_code:'ca' })).toBeNull();
    expect(areaFromAddress({ city:'M4L 3H1', country_code:'ca' })).toBeNull();
    expect(areaFromAddress(null)).toBeNull();
  });
});
