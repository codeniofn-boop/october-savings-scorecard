import type { Category, Transaction } from './engine';
import { canadianMerchants } from './quarterly';

export interface Coordinates { lat: number; lon: number }
export type PlaceKind = 'gas' | 'groceries' | 'gym' | 'coffee' | 'pharmacy';
export const defaultLocationCountry = 'ca' as const;
export interface MapElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: Coordinates;
  tags?: Record<string, string>;
}
export interface NearbyPlace extends Coordinates {
  id: string;
  name: string;
  kind: PlaceKind;
  address: string;
  distanceKm: number;
  url: string;
  usuallyCheaper: boolean;
}

// Detection is a local hint, not a claim about where the user lives.
const cities = ['Toronto', 'Ottawa', 'Montreal', 'Montréal', 'Vancouver', 'Calgary', 'Edmonton', 'Winnipeg', 'Halifax', 'Victoria', 'Saskatoon', 'Regina', 'Quebec City', 'Québec', 'Hamilton', 'Mississauga', 'Brampton', 'Kitchener', 'Waterloo', 'London', 'Windsor', 'Kelowna', 'Surrey', 'Burnaby', 'Richmond', 'Seattle', 'New York', 'Chicago', 'Boston', 'Los Angeles', 'San Francisco', 'Portland', 'Austin', 'Denver', 'Miami'];
export function detectUsualCity(transactions: Pick<Transaction, 'description' | 'amount' | 'excluded'>[]) {
  const counts = cities.map(city => ({ city, count: transactions.filter(t => t.amount < 0 && !t.excluded && new RegExp(`\\b${city}\\b`, 'i').test(t.description)).length }))
    .filter(item => item.count >= 2).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
  const first = counts[0];
  if (!first || first.count === counts[1]?.count) return null;
  return { city: first.city, matches: first.count };
}

export function distanceKm(a: Coordinates, b: Coordinates) {
  const rad = Math.PI / 180;
  const value = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(Math.max(0, 1 - value)));
}

function kindFor(tags: Record<string, string>): PlaceKind | null {
  if (tags['amenity'] === 'fuel') return 'gas';
  if (['supermarket', 'grocery'].includes(tags['shop'] ?? '')) return 'groceries';
  if (tags['leisure'] === 'fitness_centre' || tags['sport'] === 'fitness') return 'gym';
  if (tags['amenity'] === 'cafe') return 'coffee';
  if (tags['amenity'] === 'pharmacy') return 'pharmacy';
  return null;
}

const categoryForKind: Record<PlaceKind, Category> = { gas: 'transport', groceries: 'groceries', gym: 'subscriptions', coffee: 'dining', pharmacy: 'health' };
const normalizeName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

export function isUsuallyCheaper(name: string, kind: PlaceKind) {
  const normalized = normalizeName(name);
  const category = categoryForKind[kind];
  return canadianMerchants.some(entry => entry.cheaper && entry.category === category && entry.aliases.some(alias => normalized.includes(normalizeName(alias))));
}

export function placesFromMap(elements: MapElement[], origin: Coordinates): NearbyPlace[] {
  const found: NearbyPlace[] = [];
  for (const element of elements) {
    if (!['node', 'way', 'relation'].includes(element.type) || !Number.isSafeInteger(element.id) || element.id <= 0) continue;
    const tags = element.tags ?? {};
    const kind = kindFor(tags);
    const name = tags['name'];
    if (!kind || !name) continue;
    const lat = element.lat ?? element.center?.lat;
    const lon = element.lon ?? element.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat!) > 90 || Math.abs(lon!) > 180) continue;
    const coordinates = { lat: lat!, lon: lon! };
    const distance = distanceKm(origin, coordinates);
    if (distance > (kind === 'gas' ? 5 : 3)) continue;
    if (found.some(p => p.name.toLowerCase() === name.toLowerCase() && distanceKm(p, coordinates) < .08)) continue;
    found.push({ id: `${element.type}/${element.id}`, name, kind, ...coordinates, distanceKm: distance, usuallyCheaper: isUsuallyCheaper(name, kind),
      address: [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean).join(' '),
      url: `https://www.openstreetmap.org/${element.type}/${element.id}` });
  }
  return found.sort((a, b) => Number(b.usuallyCheaper) - Number(a.usuallyCheaper) || a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
}

export function overpassQuery(origin: Coordinates) {
  const at = (meters: number) => `(around:${meters},${origin.lat},${origin.lon})`;
  const selectors = [
    `nwr${at(3000)}["shop"~"^(supermarket|grocery)$"]["name"]`,
    `nwr${at(3000)}["leisure"="fitness_centre"]["name"]`,
    `nwr${at(3000)}["sport"="fitness"]["name"]`,
    `nwr${at(3000)}["amenity"="cafe"]["name"]`,
    `nwr${at(3000)}["amenity"="pharmacy"]["name"]`,
    `nwr${at(5000)}["amenity"="fuel"]["name"]`,
  ];
  return `[out:json][timeout:25];(\n${selectors.map(selector => `  ${selector};`).join('\n')}\n);out center;`;
}

export function gasSavings(input: { currentPriceCents: number; alternativePriceCents: number; litresMonthly: number; tripsMonthly: number; extraRoundTripKm: number; litresPer100Km: number }) {
  if (Object.values(input).some(value => !Number.isFinite(value) || value < 0)) return null;
  const grossMonthly = Math.round((input.currentPriceCents - input.alternativePriceCents) * input.litresMonthly);
  const extraDrivingMonthly = Math.round(input.extraRoundTripKm * input.tripsMonthly * input.litresPer100Km / 100 * input.alternativePriceCents);
  const netMonthly = grossMonthly - extraDrivingMonthly;
  return { grossMonthly, extraDrivingMonthly, netMonthly, netYearly: netMonthly * 12 };
}

export function alternativesFor(places: NearbyPlace[], category: string, merchant: string, name: string) {
  const kind = category === 'groceries' ? 'groceries' : category === 'transport' ? 'gas' : category === 'dining' ? 'coffee' : /gym|fitness/i.test(name) ? 'gym' : category === 'health' ? 'pharmacy' : null;
  const current = normalizeName(merchant);
  return places.filter(place => place.kind === kind && !current.includes(normalizeName(place.name)))
    .sort((a, b) => Number(b.usuallyCheaper) - Number(a.usuallyCheaper) || a.distanceKm - b.distanceKm || a.id.localeCompare(b.id)).slice(0, 5);
}
