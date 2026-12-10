import nlp from 'compromise';
import { categoryLabels } from './engine';
import { merchantDisplayNames } from './merchant';
import { strategyLabels } from './quarterly';
import type { NarrativeInput } from './narrative';

export const reportMoney = (cents: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
const brandWords: Record<string,string> = { doordash:'DoorDash', cvs:'CVS', ubereats:'UberEats' };
export const storeName = (name: string) => merchantDisplayNames[name.trim().toLowerCase()] ?? name.replace(/\b\p{L}[\p{L}\p{N}'’]*/gu, word => brandWords[word.toLowerCase()] ?? (word[0]?.toUpperCase() + word.slice(1)));
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const namePattern = (value: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(value)}(?:['’]s)?(?![\\p{L}\\p{N}])`, 'giu');
export function approvedNames(input: NarrativeInput) {
  return [...new Set([...input.merchantTotals.map(m => m.merchant), ...input.suggestions.flatMap(s => [s.merchant, ...(s.alternative ? [s.alternative] : [])]), ...input.spendingFlags.flatMap(f => f.merchant ? [f.merchant] : []), ...(input.city ? [input.city] : []), ...(input.profile?.homeArea ? [input.profile.homeArea, input.profile.homeArea.split(',')[0] ?? ''] : []), ...input.nearbyPlaces.map(p => p.name)])];
}
export function approvedAmounts(input: NarrativeInput) {
  return new Set([...input.categoryTotals.flatMap(c => [c.totalCents,c.monthlyAverageCents]), ...input.merchantTotals.flatMap(m => [m.totalCents,m.monthlyAverageCents]), ...input.suggestions.flatMap(s => [s.monthlyCents,s.yearlyCents,s.monthlyLowCents,s.monthlyHighCents,s.yearlyLowCents,s.yearlyHighCents]), ...input.spendingFlags.flatMap(f => [f.monthlyCents,f.yearlyCents])]);
}
export function formatNarrativeText(text: string, input: NarrativeInput) {
  const number = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
  const money = new RegExp(`(?:(?:(?:CAD|USD|CA|US|C|U)\\s*)?\\$\\s*(${number})|\\b(?:CAD|USD)\\s+(${number})|(${number})\\s*(dollars?|cents?)\\b)(?:\\s+(?:CAD|USD)\\b)?`, 'gi');
  let formatted = text.replace(money, (_match: string, major: string | undefined, labelled: string | undefined, value: string | undefined, unit: string | undefined) => {
    const amount = Number((major ?? labelled ?? value ?? '').replaceAll(',',''));
    return reportMoney(Math.round(amount * (/cents?/i.test(unit ?? '') ? 1 : 100)));
  });
  for (const name of approvedNames(input).sort((a,b) => b.length-a.length)) formatted = formatted.replace(namePattern(name), matched => {
    const possessive = /['’]s$/i.test(matched) && !/['’]s$/i.test(name) ? '’s' : '';
    return storeName(name) + possessive;
  });
  return formatted;
}
// Generic nouns are allowed after a shopping/location verb; unrecognised names
// are rejected rather than trusting the model's own list of cited entities.
const generic = new Set(('a an the your you our own this that these those another approved merchant place local nearby store stores shop shops supermarket supermarkets grocery groceries gas fuel station stations gym gyms coffee cafe cafes pharmacy pharmacies city location area neighbourhood neighborhood spending saving savings budget plan quarter quarterly month monthly year yearly week weekly day daily trip trips purchase purchases subscription subscriptions fee fees account accounts bill bills price prices current extra driving distance cost costs effort easy moderate hard estimate estimates range exact published review progress results change changes action actions option options alternative alternatives manageable one first next every only same small fewer combine reduce reducing shopping checking switching comparing comparison comparison before after around up away straight line map according built in swap table check new habits routine home work time transport dining health subscriptions entertainment utilities housing insurance education travel personal care other money total average potential repeat late bank avoid stop loyalty cancel negotiate timing bulk consider focus start choose keep use make can could may will would should is are was were be been being have has had do does did not no and or but with without for on of from to at in into near by per than as if then now right available informed informational financial advice increase duplicate after payday spike frequent purchases flag flags prompt problem numbers guaranteed supplied included three months three-month top five private circumstances fit low high priority priorities balance tradeoffs practical more less savings-versus-effort').split(' '));
export function proseRule(text: string, input: NarrativeInput): string | null {
  // No percentage is approved in this payload. Do not derive one from totals.
  if (/%|\b(?:percent(?:age)?|per\s+cent|basis\s+points?)\b/i.test(text)) return 'percentage not in data';
  if (/\b(?:supplied|flags?|flagged|inputs?|data provided|map results)\b/i.test(text)) return 'unnatural wording';
  if (/@|https?:\/\/|\b[A-Z]\d[A-Z][ -]?\d[A-Z]\d\b/i.test(text)) return 'private detail';
  if (/\$\s*\d[\d,.]*\s*(?:[kmb]\b|million\b|thousand\b)|\d[\d,.]*\s*(?:bucks?|grand)\b/i.test(text)) return 'abbreviated amount';
  const numberWord = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|and|\\d[\\d,.]*)';
  const compound = new RegExp(`(${numberWord}(?:[ -]+${numberWord})*)\\s+dollars?\\s+(?:and\\s+)?(${numberWord}(?:[ -]+${numberWord})*)\\s+cents?`, 'gi');
  const monetaryText = text.replace(compound, (original: string, major: string, minor: string) => {
    const majorValues = nlp(major).numbers().get(0), minorValues = nlp(minor).numbers().get(0);
    const dollars = Array.isArray(majorValues) ? majorValues[0] : majorValues;
    const cents = Array.isArray(minorValues) ? minorValues[0] : minorValues;
    if (typeof dollars !== 'number' || typeof cents !== 'number' || cents < 0 || cents >= 100) return original;
    return `$${(dollars + cents / 100).toFixed(2)}`;
  });
  const amounts = approvedAmounts(input);
  const numeric = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
  const money = new RegExp(`(?:(?:(?:CAD|USD|CA|US|C|U)\\s*)?\\$\\s*(-?${numeric})|\\b(?:CAD|USD)\\s+(-?${numeric})|(-?${numeric})\\s*(?:dollars?|cents?)\\b)`, 'gi');
  for (const match of monetaryText.matchAll(money)) {
    const raw = match[1] ?? match[2] ?? match[3];
    if (!raw) return 'unapproved dollar amount';
    const value = Number(raw.replaceAll(',','')) * (/cents?\b/i.test(match[0]) ? 1 : 100);
    const cents = Math.round(value);
    if (!Number.isSafeInteger(cents) || Math.abs(value-cents) > 0.000001 || !amounts.has(cents)) return 'unapproved dollar amount';
    if (/\bUSD\b|US\$|U\$/i.test(match[0]) && input.quarter.currency !== 'USD') return 'wrong currency';
    if (/\bCAD\b|CA\$|C\$/i.test(match[0]) && input.quarter.currency !== 'CAD') return 'wrong currency';
  }
  // NLP catches written-out currency amounts too, e.g. "twenty dollars".
  for (const item of nlp(monetaryText).numbers().json()) {
    const unit = item.number?.unit ?? '';
    if (/dollars?|cents?/i.test(unit)) {
      const value = (item.number?.num ?? NaN) * (/cents?/i.test(unit) ? 1 : 100);
      if (!Number.isSafeInteger(Math.round(value)) || Math.abs(value-Math.round(value)) > 0.000001 || !amounts.has(Math.round(value))) return 'unapproved dollar amount';
    }
  }
  // Mask complete approved names, longest first; partial names are not approval.
  let remaining = monetaryText;
  for (const name of approvedNames(input).sort((a,b) => b.length-a.length)) remaining = remaining.replace(namePattern(name), 'approved merchant');
  const months = Array.from({length:3}, (_,i) => new Intl.DateTimeFormat('en', {month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(Number(input.quarter.first.slice(0,4)), Number(input.quarter.first.slice(5,7))-1+i,1))));
  for (const label of [...Object.values(categoryLabels), ...Object.values(strategyLabels), ...months, input.quarter.currency]) remaining = remaining.replace(namePattern(label), 'approved');
  const doc = nlp(remaining);
  if (doc.places().found || doc.organizations().found || doc.people().found) return 'unapproved merchant or place';
  if (doc.match('#ProperNoun').out('array').some((name: string) => name.toLowerCase().split(/\W+/).some(word => word && !generic.has(word)))) return 'unapproved merchant or place';
  // Capitalised name phrases can be misclassified as ordinary verbs by NLP.
  for (const match of remaining.matchAll(/\b(?:\p{Lu}[\p{L}'’]*\s+)+\p{Lu}[\p{L}'’]*\b/gu)) {
    if (match[0].toLowerCase().split(/\s+/).some(word => !generic.has(word))) return 'unapproved merchant or place';
  }
  // Lowercase invented stores/places still fail after explicit reference verbs.
  for (const match of remaining.matchAll(/\b(?:at|from|near|visit|try|consider|switch\s+to|shop\s+at|in)\s+([\p{L}][\p{L}'’ -]*)/giu)) {
    const phrase = (match[1] ?? '').split(/\b(?:and|or|but|to|for|with|which|that|is|was|can|could|would|should|will|instead|where|when|until)\b/i)[0] ?? '';
    if (/^(?:(?:a|an|the|your|this|that)\s+(?:approved|shopping|cart|routine|budget|spending|saving|plan|change|trip|price|place)|action-|place\s|recurring\b)/i.test(phrase)) continue;
    const firstWord = phrase.toLowerCase().split(/[\s-]+/)[0] ?? '';
    if (/^(?:a|an|the|your|this|that|replacing|reminders|automatic|purchases|exchange|ranked)\b/i.test(phrase) || (/^(?:try|consider)\b/i.test(match[0]) && nlp(firstWord).match('#Verb').found)) continue;
    if (phrase.toLowerCase().split(/[\s-]+/).some(word => word && !generic.has(word) && !/^\d+$/.test(word))) return 'unapproved merchant or place';
  }
  for (const match of remaining.matchAll(/(?:^|[.!?]\s+)([\p{L}'’ -]+?)\s+(?:is nearby|is near|offers|sells|is located)\b/giu)) {
    if ((match[1] ?? '').toLowerCase().split(/[\s-]+/).some(word => word && !generic.has(word))) return 'unapproved merchant or place';
  }
  return null;
}
export const proseIsGrounded = (text: string, input: NarrativeInput) => proseRule(text,input) === null;
