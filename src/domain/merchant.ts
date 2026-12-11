import { maskSensitive } from './mask';
import { cleanDescriptor, parseDescriptor, provinces, states } from './descriptor';

// One clean, lowercase merchant identity per store, used for grouping and suggestions.
const brands: [RegExp, string][] = [
  [/\bUBER\s*EATS\b|\bUBEREATS\b/, 'uber eats'],
  [/\bUBER/, 'uber'],
  [/\bTIM\s*HORTONS?\b|\bTIMS\b/, 'tim hortons'],
  [/\bMAC\s*'?\s*S\b|\bMACS\b/, 'mac s convenience'],
  [/\bAMZN\b|\bAMAZON\b(?!\s*PRIME)/, 'amazon'],
  [/\bAMAZON\s*PRIME\b|\bPRIME\s*VIDEO\b/, 'amazon prime'],
  [/\bA\s*&\s*W\b/, 'a and w'],
  [/\b7\s*-?\s*ELEVEN\b|\bSEVEN\s*-?\s*ELEVEN\b/, '7 eleven'],
  [/\bMC\s*DONALD'?\s*S?\b/, 'mcdonald s'],
  [/\bDOOR\s*DASH\b|\bDD\s*\*\s*DOORDASH\b/, 'doordash'],
  [/\bPRESTO\b/, 'presto'],
  [/\bSHOPPERS\s+DRUG\b/, 'shoppers drug mart'],
  [/\bCOMPASS\b.*\b(?:VANCOUVER|BC|TRANSLINK)\b|\bTRANSLINK\b/, 'compass'],
];
/** Money sent to or received from a person: Interac e-Transfer ("E-TRANSFER", "E-TRF", "E-TFR"), Zelle, Venmo, Cash App.
 * Not "INTERAC PURCHASE", which is a debit-card purchase at a store. */
export const personToPerson = /\bE-?\s?(?:TRANSFER|TRF|TFR)\b|\bZELLE\b|\bVENMO\b|\bCASH\s?APP\b/i;
/** One merchant for every person-to-person payment, so the other person's name is never used as a store name. */
export const personalTransfer = 'personal transfers';
// Payment processors put their own code before the real store name: "SQ *BLUE BOTTLE", "PAYPAL *STEAMGAMES".
// Words banks put before the company on bills and automatic payments, and BMO's two-letter codes ("[DN]", "[CW]").
const bankPrefix = /^\s*(?:\[[A-Z]{2}\]\s*|(?:BILL\s+(?:PAYMENT|PMT|PYMT)|MISC\.?\s+(?:PAYMENT|PMT)|PRE-?\s?AUTHORI[SZ]ED\s+(?:DEBIT|PAYMENT|PMT)|AUTOMATIC\s+(?:PAYMENT|DEBIT)|AUTO\s?PAY(?:MENT)?)\b\s*[-:]?\s*)+/;
const processorPrefix = /^\s*(?:SQ|TST|SP|PAYPAL|PP|CKO|ZTL|PY|IC|BT|DD|GOOGLE|APPLE\.COM\/BILL)\s*\*\s*/;
const months = /^(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)$/;
const leading = new Set(['ONLINE', 'POS', 'IDP', 'PURCHASE', 'DEBIT', 'CARD', 'PAYMENT']);
const regions = new Set([...provinces, ...states]);

export function cleanMerchant(description: string): string {
  const raw = maskSensitive(description).toUpperCase().replace(bankPrefix, ' ').replace(processorPrefix, ' ')
    .replace(/HELP\.UBER\.COM/g, ' ')// Web-address names keep the store: "AMAZON.CA" -> AMAZON, "WWW.COSTCO.CA/X" -> COSTCO.
    .replace(/\bhttps?:\/\//g, ' ').replace(/\bWWW\./g, ' ').replace(/\b([A-Z0-9-]+)(?:\.[A-Z0-9-]+)*\.(?:COM|CA|NET|ORG)\b\S*/g, ' $1 ')
    .replace(/[*/]/g, ' ');
  if (personToPerson.test(raw)) return personalTransfer;
  const brand = brands.find(([pattern]) => pattern.test(raw));
  if (brand) return brand[1];
  let tokens = cleanDescriptor(raw).replace(/\bPAYMENT\b/g, ' ').split(' ').filter(Boolean);
  while (tokens.length > 1 && (leading.has(tokens[0]!) || months.test(tokens[0]!) || /^\d{1,2}$/.test(tokens[0]!))) tokens.shift();
  // Drop numbers and codes that mix letters and digits ("K3F7", "2K3J45").
  tokens = tokens.filter(t => !/\d/.test(t));
  const parsed = parseDescriptor(tokens.join(' '));
  if (tokens.length >= 2 && regions.has(tokens.at(-1)!)) tokens.pop();
  const city = parsed?.city?.toUpperCase().split(' ');
  if (city && tokens.length > city.length && tokens.slice(-city.length).join(' ') === city.join(' ')) tokens = tokens.slice(0, -city.length);
  return tokens.join(' ').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export const merchantDisplayNames: Record<string, string> = { 'rent (e-transfer)': 'Rent (e-Transfer)', 'uber': 'Uber', 'uber eats': 'Uber Eats', 'tim hortons': 'Tim Hortons', 'mac s convenience': "Mac's Convenience", 'amazon': 'Amazon', 'amazon prime': 'Amazon Prime', 'a and w': 'A&W', 'presto': 'PRESTO', 'compass': 'Compass Card', 'lcbo': 'LCBO', '7 eleven': '7-Eleven', 'mcdonald s': "McDonald's", 'doordash': 'DoorDash', 'personal transfers': 'e-Transfers and personal payments' };
// Brand spellings for single words inside longer names ("cvs pharmacy" → "CVS Pharmacy").
const brandWords: Record<string, string> = { doordash: 'DoorDash', cvs: 'CVS', ubereats: 'Uber Eats', lcbo: 'LCBO', ikea: 'IKEA', bmo: 'BMO', rbc: 'RBC', td: 'TD', cibc: 'CIBC', ttc: 'TTC', hbo: 'HBO', youtube: 'YouTube', iphone: 'iPhone', paypal: 'PayPal', freshco: 'FreshCo', homesense: 'HomeSense', goodlife: 'GoodLife', winners: 'Winners', 'mcdonald': "McDonald's" };
const keepLower = new Set(['and', 'of', 'the', 'at', 'on', 'for', 'to', 'a']);
/** The one way a merchant name is shown anywhere in the app or report. */
export function displayMerchantName(name: string, category?: string): string {
  const key = name.trim().toLowerCase();
  if (!key) return name;
  if (merchantDisplayNames[key]) return merchantDisplayNames[key]!;
  const words = key.replace(/\s+/g, ' ').split(' ');
  // Fees read as a phrase ("Bank late fee"), stores as a name ("Whole Foods Market").
  if (category === 'fees') return words.map((w, i) => brandWords[w] ?? (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w)).join(' ');
  return words.map((w, i) => brandWords[w] ?? (i > 0 && keepLower.has(w) ? w : w.replace(/^\p{L}/u, c => c.toUpperCase()))).join(' ').replace(/\b(\p{L}+) S\b/gu, "$1's");
}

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
