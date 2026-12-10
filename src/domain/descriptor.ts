import { maskSensitive } from './mask';

export type Country = 'ca' | 'us';
/** `known`: the place came from the city list or a postal code. An unknown single word before a region code may just be the end of a store name ("THE CORNER CO" is not Corner, Colorado). */
export interface ParsedLocation { city: string | null; region: string | null; country: Country | null; postalPrefix: string | null; area: string; known: boolean }

export const provinces = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
export const states = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const fsaProvince: Record<string, string> = { A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC', K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON', R: 'MB', S: 'SK', T: 'AB', V: 'BC', X: 'NT', Y: 'YT' };
// Multi-word and city-only descriptors need a known name; single words before a region code do not.
const knownCities = ['Quebec City', 'Niagara Falls', 'St Catharines', 'St Johns', 'Thunder Bay', 'Red Deer', 'Prince George', 'North Vancouver', 'West Vancouver', 'Richmond Hill', 'North York', 'East York', 'Ajax', 'Pickering', 'Whitby', 'Milton', 'Newmarket', 'Aurora', 'Stoney Creek', 'New York', 'Los Angeles', 'San Francisco', 'San Diego', 'San Jose', 'Las Vegas', 'Salt Lake City', 'Kansas City', 'New Orleans',
  'Toronto', 'Etobicoke', 'Scarborough', 'Oakville', 'Burlington', 'Ottawa', 'Montreal', 'Laval', 'Vancouver', 'Calgary', 'Edmonton', 'Winnipeg', 'Halifax', 'Victoria', 'Saskatoon', 'Regina', 'Hamilton', 'Mississauga', 'Brampton', 'Markham', 'Vaughan', 'Kitchener', 'Waterloo', 'Guelph', 'London', 'Windsor', 'Kelowna', 'Surrey', 'Burnaby', 'Richmond', 'Gatineau', 'Kingston', 'Barrie', 'Oshawa',
  'York', 'Thornhill', 'Woodbridge', 'Concord', 'Maple', 'Bolton', 'Caledon', 'Georgetown', 'Orangeville', 'Bowmanville', 'Courtice', 'Uxbridge', 'Stouffville', 'Bradford', 'Innisfil', 'Collingwood', 'Peterborough', 'Belleville', 'Cobourg', 'Sarnia', 'Sudbury', 'North Bay', 'Sault Ste Marie', 'Timmins', 'Cambridge', 'Brantford', 'Woodstock', 'Stratford', 'Welland', 'Grimsby', 'Nepean', 'Kanata', 'Orleans', 'Longueuil', 'Sherbrooke', 'Trois Rivieres', 'Levis', 'Saguenay', 'Moncton', 'Fredericton', 'Saint John', 'Charlottetown', 'Lethbridge', 'Medicine Hat', 'Airdrie', 'Nanaimo', 'Kamloops', 'Abbotsford', 'Langley', 'Coquitlam', 'Delta', 'Chilliwack', 'Prince Albert', 'Brandon', 'Whitehorse', 'Yellowknife', 'Port Credit',
  'Seattle', 'Chicago', 'Boston', 'Portland', 'Austin', 'Denver', 'Miami', 'Houston', 'Dallas', 'Phoenix', 'Atlanta', 'Philadelphia', 'Detroit', 'Minneapolis', 'Buffalo'];
const cityPrefixes = new Set(['NORTH', 'SOUTH', 'EAST', 'WEST', 'NEW', 'PORT', 'FORT', 'MOUNT', 'ST', 'STE', 'LAKE']);
export const isPostalArea = (area: string) => /^(?:[A-Z]\d[A-Z]|\d{3}) area\b/i.test(area.trim());
const noiseWords = /\b(?:POS|PURCHASE|DEBIT|(?<!PORT )CREDIT|VISA|MC|MASTERCARD|INTERAC|CONTACTLESS|TAP|CHIP|APPLE PAY|GOOGLE PAY|RETAIL|PRE-?AUTH|RECURRING|IDP|FPOS|OPOS|CARD)\b/g;
const genericWords = new Set(['STORE', 'GAS', 'MARKET', 'BAR', 'CAFE', 'FOODS', 'FOOD', 'INC', 'LTD', 'CO', 'THE', 'AND', 'STATION', 'PHARMACY', 'SUPERMARKET']);
const onlinePattern = /www\.|\.com\b|\.ca\b|\.net\b|https?:|\bonline\b|\bamazon\b|\bamzn\b|\bnetflix\b|\bspotify\b|\bpaypal\b|\bgoogle\b|\bapple\b|\buber ?eats\b|\bdoordash\b|\bskip ?the ?dishes\b|\baudible\b|\bdisney\b|\bsteam\b|\bpatreon\b|\bshopify\b|\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b/i;
export const fuelPattern = /\b(shell|esso|petro|petro-canada|husky|pioneer|ultramar|chevron|mobil|exxon|sunoco|circle k|gas|fuel|costco gas)\b/i;
export const title = (value: string) => value.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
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
  return { city: city ? title(city) : null, region, country, postalPrefix, area: label(city, region, postalPrefix), known: Boolean(known || postalPrefix) };
}
