// Reads transactions out of the text of a PDF bank or credit card statement.
// Built for the layouts of Canada's big banks (RBC, TD, Scotiabank, BMO, CIBC), in English or French:
// dates without a year ("Sep 5", "05 Aug", "SEP05"), withdrawal / deposit / balance columns, the date
// printed once per day, two-line descriptions, and credits written as "-$5.00", "5.00-", "5.00 CR" or "(5.00)".
// Pure and browser-safe: it never sees the file, only positioned text pieces.

export interface TextCell { text: string; x: number; y: number; w?: number }
export interface StatementRow { date: string; description: string; amount: number }
export type StatementKind = 'bank' | 'card' | 'unknown';

const monthNumbers: Record<string, number> = {
  jan: 1, january: 1, janv: 1, janvier: 1,
  feb: 2, february: 2, fev: 2, fevr: 2, fevrier: 2,
  mar: 3, march: 3, mars: 3,
  apr: 4, april: 4, avr: 4, avril: 4,
  may: 5, mai: 5,
  jun: 6, june: 6, juin: 6,
  jul: 7, july: 7, juil: 7, juillet: 7,
  aug: 8, august: 8, aout: 8,
  sep: 9, sept: 9, september: 9, septembre: 9,
  oct: 10, october: 10, octobre: 10,
  nov: 11, november: 11, novembre: 11,
  dec: 12, december: 12, decembre: 12,
};
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const month = (word: string) => monthNumbers[plain(word).replace(/\.$/, '')] ?? null;
const pad = (n: number) => String(n).padStart(2, '0');
const validDay = (d: number) => d >= 1 && d <= 31;

/** A cell that is only a date: "Sep 5", "Sep. 3", "SEP05", "05 Aug", "12 sept.", "2026-09-05". Year may be missing. */
function dateToken(text: string): { year: number | null; month: number; day: number } | null {
  const t = text.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  m = t.match(/^(\d{1,2})\s+([A-Za-zÀ-ÿ]{3,9})\.?(?:,?\s+(\d{4}))?$/);
  if (m && month(m[2]!) && validDay(Number(m[1]))) return { year: m[3] ? Number(m[3]) : null, month: month(m[2]!)!, day: Number(m[1]) };
  m = t.match(/^([A-Za-zÀ-ÿ]{3,9})\.?\s*(\d{1,2})(?:,?\s+(\d{4}))?$/);
  if (m && month(m[1]!) && validDay(Number(m[2]))) return { year: m[3] ? Number(m[3]) : null, month: month(m[1]!)!, day: Number(m[2]) };
  return null;
}

/** "1,234.56", "$6.45", "-$500.00", "300.00-", "250.00 CR", "(5.00)", "1 234,56": the size, and whether it carries a minus, CR or DR. */
function amountToken(text: string): { cents: number; minus: boolean; cr: boolean; dr: boolean } | null {
  const m = text.trim().match(/^(\()?\s*([-+])?\s*(?:C\$|CA\$|US\$|\$)?\s*([-+])?\s*(\d{1,3}(?:[ , ]\d{3})+|\d+)[.,](\d{2})\s*(?:\$)?\s*(\))?\s*(CR|DR|-)?$/i);
  if (!m) return null;
  const cents = Number(m[4]!.replace(/[ , ]/g, '')) * 100 + Number(m[5]);
  const minus = m[2] === '-' || m[3] === '-' || m[7] === '-' || Boolean(m[1] && m[6]);
  return { cents, minus, cr: /^cr$/i.test(m[7] ?? ''), dr: /^dr$/i.test(m[7] ?? '') };
}

type Column = 'withdraw' | 'deposit' | 'balance' | 'amount' | 'skip' | 'date' | 'description';
function headerColumn(text: string): Column | null {
  const t = plain(text);
  if (/ref\.?\s*#|reference|spend categor|categor/.test(t)) return 'skip';
  if (/withdraw|debit|deducted|cheques|retraits/.test(t)) return 'withdraw';
  if (/deposit|credit|added|depots/.test(t)) return 'deposit';
  if (/balance|solde/.test(t)) return 'balance';
  if (/^amount|montant/.test(t)) return 'amount';
  if (/date/.test(t)) return 'date';
  if (/description|details|activity|transactions|detail/.test(t)) return 'description';
  return null;
}

const skipLine = /opening balance|closing balance|balance forward|previous (?:statement )?balance|new balance|starting balance|ending balance|\btotals?\b|subtotal|minimum payment|credit limit|available credit|solde (?:d'ouverture|de cloture|precedent|reporte)|page \d+ (?:of|de)|interest rate|taux d'interet/;
const noise = /page \d+|account (?:number|no)|continued|statement|www\.|1-8\d\d|summary|sommaire|releve/;

interface Line { cells: TextCell[]; text: string }
function toLines(cells: TextCell[]): Line[] {
  const sorted = [...cells].filter(c => c.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextCell[][] = [];
  for (const cell of sorted) {
    const current = lines.at(-1);
    if (current && Math.abs((current[0]?.y ?? 0) - cell.y) <= 3) current.push(cell); else lines.push([cell]);
  }
  return lines.map(l => { const row = l.sort((a, b) => a.x - b.x); return { cells: row, text: row.map(c => c.text.trim()).join(' ') }; });
}
const centre = (c: TextCell) => c.x + (c.w ?? c.text.length * 5) / 2;

/** Statement period → which year each month belongs to. */
function yearResolver(text: string) {
  const t = plain(text);
  const word = '([a-z]{3,9})\\.?';
  const range = t.match(new RegExp(`${word}\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\s*(?:-|–|to|au|a)\\s*${word}\\s+(\\d{1,2}),?\\s+(\\d{4})`));
  const short = t.match(new RegExp(`${word}\\s?(\\d{1,2})/(\\d{2})\\s*-\\s*${word}\\s?(\\d{1,2})/(\\d{2})`));
  const dayFirst = t.match(/(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{4})\s*(?:-|–|to|au|a)\s*(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{4})/);
  let start: { year: number; month: number } | null = null, end: { year: number; month: number } | null = null;
  if (range && month(range[1]!) && month(range[4]!)) {
    const endYear = Number(range[6]);
    const startMonth = month(range[1]!)!, endMonth = month(range[4]!)!;
    end = { year: endYear, month: endMonth };
    start = { year: range[3] ? Number(range[3]) : startMonth > endMonth ? endYear - 1 : endYear, month: startMonth };
  } else if (short && month(short[1]!) && month(short[4]!)) {
    start = { year: 2000 + Number(short[3]), month: month(short[1]!)! };
    end = { year: 2000 + Number(short[6]), month: month(short[4]!)! };
  } else if (dayFirst && month(dayFirst[2]!) && month(dayFirst[5]!)) {
    start = { year: Number(dayFirst[3]), month: month(dayFirst[2]!)! };
    end = { year: Number(dayFirst[6]), month: month(dayFirst[5]!)! };
  }
  const years = [...t.matchAll(/\b(20\d{2})\b/g)].map(m => Number(m[1]));
  const common = years.length ? years.sort((a, b) => years.filter(y => y === b).length - years.filter(y => y === a).length)[0]! : null;
  return (m: number): number | null => {
    if (start && end) return start.year === end.year ? end.year : m >= start.month ? start.year : end.year;
    return common;
  };
}

export function readStatementText(pages: TextCell[][]): { rows: StatementRow[]; kind: StatementKind } {
  const allLines = pages.map(toLines);
  const yearFor = yearResolver(allLines.flat().slice(0, 400).map(l => l.text).join('\n'));
  const rows: StatementRow[] = [];
  let kind: StatementKind = 'unknown';
  let header: { col: Column; x: number }[] | null = null;

  for (const lines of allLines) {
    let pending: { date: string; description: string } | null = null;
    let lastRow: StatementRow | null = null;
    let lastDate: string | null = null;
    let joinable = false;
    for (const line of lines) {
      const lower = plain(line.text);
      const cols = line.cells.map(c => ({ col: headerColumn(c.text), x: centre(c), cell: c }));
      const isHeader = !line.cells.some(c => amountToken(c.text)) && cols.filter(c => c.col && c.col !== 'description').length >= 2 && cols.some(c => c.col === 'amount' || c.col === 'withdraw' || c.col === 'deposit');
      if (isHeader) {
        header = cols.filter(c => c.col).map(c => ({ col: c.col!, x: c.col === 'skip' ? c.cell.x : c.x }));
        const has = (c: Column) => header!.some(h => h.col === c);
        kind = has('withdraw') && has('deposit') ? 'bank' : 'card';
        pending = null; lastRow = null; joinable = false;
        continue;
      }
      if (!header) continue;
      if (skipLine.test(lower)) { pending = null; joinable = false; continue; }

      const skipXs = header.filter(h => h.col === 'skip').map(h => h.x);
      const amounts: { value: NonNullable<ReturnType<typeof amountToken>>; x: number }[] = [];
      const dates: string[] = [];
      const words: string[] = [];
      line.cells.forEach((cell, i) => {
        const next = line.cells[i + 1];
        const merged = next && /^(CR|DR)$/i.test(next.text.trim()) ? `${cell.text} ${next.text}` : cell.text;
        if (/^(CR|DR)$/i.test(cell.text.trim()) && i > 0 && amountToken(`${line.cells[i - 1]!.text} ${cell.text}`)) return;
        const amount = amountToken(merged);
        if (amount) { amounts.push({ value: amount, x: centre(cell) }); return; }
        const date = dateToken(cell.text);
        if (date) {
          const year = date.year ?? yearFor(date.month);
          if (year) dates.push(`${year}-${pad(date.month)}-${pad(date.day)}`);
          return;
        }
        if (skipXs.some(x => Math.abs(cell.x - x) <= 25)) return;
        words.push(cell.text.trim());
      });
      const description = words.join(' ').replace(/\s+/g, ' ').trim();

      if (!amounts.length) {
        if (dates[0] && description) { pending = { date: dates[0], description }; joinable = false; }
        else if (!dates.length && description && !noise.test(lower)) {
          if (pending) pending.description += ` ${description}`;
          else if (lastRow && joinable) lastRow.description += ` ${description}`;
        } else joinable = false;
        continue;
      }

      const date: string | null = dates[0] ?? pending?.date ?? lastDate;
      const text = pending && !dates[0] ? `${pending.description} ${description}`.trim() : description;
      pending = null;
      if (!date || !text) { joinable = false; continue; }

      let amount: number | null = null;
      if (kind === 'bank') {
        const money = header.filter(h => h.col === 'withdraw' || h.col === 'deposit' || h.col === 'balance');
        for (const a of amounts) {
          const nearest = money.reduce((best, h) => Math.abs(h.x - a.x) < Math.abs(best.x - a.x) ? h : best, money[0]!);
          if (nearest.col === 'withdraw') amount = -a.value.cents;
          else if (nearest.col === 'deposit') amount = a.value.cents;
          if (amount !== null) break;
        }
      } else {
        const a = amounts.at(-1)!.value;
        // Card statements print purchases as positive; payments and refunds carry a minus or CR.
        amount = a.minus || a.cr ? a.cents : -a.cents;
      }
      if (amount === null || amount === 0) { joinable = false; continue; }
      const row = { date, description: text, amount };
      rows.push(row);
      lastRow = row; lastDate = date; joinable = true;
    }
  }

  if (kind === 'unknown') {
    // No column headings: lines that start with a full date and end with a signed amount.
    for (const line of allLines.flat()) {
      const m = line.text.match(/^(\d{4}-\d{2}-\d{2})\s+(.+?)\s+(\S+(?:\s(?:CR|DR))?)$/i);
      const amount = m ? amountToken(m[3]!) : null;
      if (!m || !amount) continue;
      rows.push({ date: m[1]!, description: m[2]!.trim(), amount: amount.minus || amount.dr ? -amount.cents : amount.cents });
    }
  }
  return { rows, kind };
}
