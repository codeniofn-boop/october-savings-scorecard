// OFX / QFX downloads ("Quicken" or "Money" in online banking). Read on the device, like CSV and PDF.
// Only the date, amount, payee name and memo of each transaction are used; account and card numbers are ignored.
import { currencies, parseCSV, type Currency, type ParseResult } from './engine';

export const isOFX = (text: string) => /^\s*(OFXHEADER:|<\?xml[^>]*>\s*<\?OFX|<OFX>)/i.test(text) || /<OFX>[\s\S]*<STMTTRN>/i.test(text.slice(0, 200_000));

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (value: string) => value.replace(/&(#\d+|[a-z]+);/gi, (all, name: string) => name.startsWith('#') ? String.fromCharCode(Number(name.slice(1))) : entities[name.toLowerCase()] ?? all);
/** A field's value: works for SGML (no closing tag) and XML (with one). */
const field = (block: string, tag: string) => { const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i')); return m ? decode(m[1]!.trim()) : ''; };
const isoDate = (value: string) => { const m = value.match(/^(\d{4})(\d{2})(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;

export function parseOFX(text: string, fallback: Currency): ParseResult {
  const declared = field(text, 'CURDEF').toUpperCase();
  const currency = (currencies as readonly string[]).includes(declared) ? declared as Currency : fallback;
  const rows = [...text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)].map(([, block]) => {
    const date = isoDate(field(block!, 'DTUSER') || field(block!, 'DTPOSTED'));
    const name = field(block!, 'NAME'), memo = field(block!, 'MEMO');
    return [date, name || memo, field(block!, 'TRNAMT')];
  });
  // Re-use the CSV reader so ids, categories, masking and the purchase-sign check are the same as for any other file.
  return parseCSV(['Date,Description,Amount', ...rows.map(r => r.map(csvCell).join(','))].join('\n'), undefined, false, currency);
}
