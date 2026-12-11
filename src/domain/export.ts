// "Download my data": plain, browser-safe file builders. No network calls here.

export interface ExportTransaction {
  date: string;
  description: string;
  merchant: string;
  category: string;
  amountCents: number;
  currency: string;
  excluded: boolean;
  sample: boolean;
}

/** Spreadsheet apps run cells starting with = + - @ as formulas; a leading apostrophe keeps text as text. */
export function csvCell(value: string | number | boolean): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function transactionsCsv(rows: ExportTransaction[]): string {
  const header = ['Date', 'Description', 'Store', 'Category', 'Amount', 'Currency', 'Counted in spending', 'Sample'];
  const lines = [...rows].sort((a, b) => a.date.localeCompare(b.date)).map(t => [
    t.date,
    t.description,
    t.merchant,
    t.category,
    // Amounts are numbers, not text: kept unquoted with two decimals, e.g. -12.34.
    (t.amountCents / 100).toFixed(2),
    t.currency,
    t.excluded ? 'No' : 'Yes',
    t.sample ? 'Yes' : 'No',
  ].map((cell, index) => index === 4 ? String(cell) : csvCell(cell)).join(','));
  return [header.join(','), ...lines].join('\r\n') + '\r\n';
}

export const exportFileName = (kind: 'everything' | 'transactions', today: Date = new Date()) =>
  // The user's own calendar date, not UTC (evening downloads in Canada would otherwise be dated tomorrow).
  `pocketplan-${kind === 'everything' ? 'all-data' : 'transactions'}-${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}.${kind === 'everything' ? 'json' : 'csv'}`;
