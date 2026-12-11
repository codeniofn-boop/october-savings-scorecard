import { parseCSV, type Currency, type ParseResult } from './engine';
import { readStatementText, type StatementKind, type TextCell } from './statement-text';

/** The parts of a loaded pdf.js document the reader uses. */
interface TextDocument {
  numPages: number;
  getPage(page: number): Promise<{ getTextContent(): Promise<{ items: object[] }> }>;
}

/** The positioned text pieces of every page, in page order. */
export async function pdfTextCells(document: TextDocument): Promise<TextCell[][]> {
  const pages: TextCell[][] = [];
  for (let p = 1; p <= document.numPages; p++) {
    const page = await document.getPage(p);
    const text = await page.getTextContent();
    const cells: TextCell[] = [];
    for (const item of text.items) {
      if (!('str' in item) || typeof item.str !== 'string' || !item.str.trim()) continue;
      const { transform, width } = item as { transform?: number[]; width?: number };
      cells.push({ text: item.str, x: transform?.[4] ?? 0, y: transform?.[5] ?? 0, ...(typeof width === 'number' ? { w: width } : {}) });
    }
    pages.push(cells);
  }
  return pages;
}

/** Statement rows read from the page text, parsed exactly like a CSV upload. */
export function statementFromCells(pages: TextCell[][], currency: Currency): ParseResult & { kind: StatementKind } {
  const { rows, kind } = readStatementText(pages);
  const csv = ['Date,Description,Amount', ...rows.map(r => `${r.date},"${r.description.replace(/"/g, '""')}",${(r.amount / 100).toFixed(2)}`)];
  const result = parseCSV(csv.join('\n'), undefined, false, currency);
  return { ...result, needsMapping: false, kind };
}

/** Reads a text-based PDF statement in the browser. The file never leaves the device. */
export async function parsePDF(file: File, currency: Currency = 'USD'): Promise<ParseResult> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const document = await task.promise;
  let pages: TextCell[][];
  try { pages = await pdfTextCells(document); } finally { await task.destroy(); }
  const { kind: _kind, ...result } = statementFromCells(pages, currency);
  return result;
}
