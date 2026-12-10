import { maskSensitive } from './mask';
import { cleanDescriptor, parseDescriptor, provinces, states } from './descriptor';

// One clean, lowercase merchant identity per store, used for grouping and suggestions.
const brands: [RegExp, string][] = [
  [/\bUBER\s*EATS\b|\bUBEREATS\b/, 'uber eats'],
  [/\bUBER/, 'uber'],
  [/\bTIM\s*HORTONS?\b|\bTIMS\b/, 'tim hortons'],
  [/\bMAC\s*'?\s*S\b|\bMACS\b/, 'mac s convenience'],
];
const months = /^(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)$/;
const leading = new Set(['ONLINE', 'POS', 'IDP', 'PURCHASE', 'DEBIT', 'CARD', 'PAYMENT']);
const regions = new Set([...provinces, ...states]);

export function cleanMerchant(description: string): string {
  const raw = maskSensitive(description).toUpperCase()
    .replace(/HELP\.UBER\.COM/g, ' ').replace(/\bhttps?:\/\/\S+|\bwww\.\S+|\b\S+\.(?:COM|CA|NET|ORG)\S*/g, ' ')
    .replace(/[*/]/g, ' ');
  const brand = brands.find(([pattern]) => pattern.test(raw));
  if (brand) return brand[1];
  let tokens = cleanDescriptor(raw).replace(/\bPAYMENT\b/g, ' ').split(' ').filter(Boolean);
  while (tokens.length > 1 && (leading.has(tokens[0]!) || months.test(tokens[0]!) || /^\d{1,2}$/.test(tokens[0]!))) tokens.shift();
  tokens = tokens.filter(t => !/^\d+$/.test(t));
  const parsed = parseDescriptor(tokens.join(' '));
  if (tokens.length >= 2 && regions.has(tokens.at(-1)!)) tokens.pop();
  const city = parsed?.city?.toUpperCase().split(' ');
  if (city && tokens.length > city.length && tokens.slice(-city.length).join(' ') === city.join(' ')) tokens = tokens.slice(0, -city.length);
  return tokens.join(' ').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export const merchantDisplayNames: Record<string, string> = { 'uber': 'Uber', 'uber eats': 'Uber Eats', 'tim hortons': 'Tim Hortons', 'mac s convenience': "Mac's Convenience" };

// "mac s convenien" → "mac s convenience": a cut-off name joins the longer merchant it starts.
export function mergeTruncatedMerchants<T extends { merchant: string }>(rows: T[]): T[] {
  const names = [...new Set(rows.map(r => r.merchant))].sort((a, b) => b.length - a.length);
  const target = new Map<string, string>();
  for (const name of names) {
    if (name.length < 6) continue;
    const longer = names.find(other => other.length > name.length && other.startsWith(name));
    if (longer) target.set(name, target.get(longer) ?? longer);
  }
  return target.size ? rows.map(r => target.has(r.merchant) ? { ...r, merchant: target.get(r.merchant)! } : r) : rows;
}
