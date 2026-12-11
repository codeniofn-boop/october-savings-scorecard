import { parseCSV, type Currency, type ParseResult } from './engine';
import { readStatementText, type TextCell } from './statement-text';

/** Reads a text-based PDF statement in the browser. The file never leaves the device. */
export async function parsePDF(file: File, currency: Currency = 'USD'): Promise<ParseResult> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const document = await task.promise;
  const pages: TextCell[][] = [];
  try {
    for (let p = 1; p <= document.numPages; p++) {
      const page = await document.getPage(p);
      const text = await page.getTextContent();
      const cells: TextCell[] = [];
      for (const item of text.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        cells.push({ text: item.str, x: item.transform[4] ?? 0, y: item.transform[5] ?? 0, w: item.width });
      }
      pages.push(cells);
    }
  } finally { await task.destroy(); }
  const { rows } = readStatementText(pages);
  const csv = ['Date,Description,Amount', ...rows.map(r => `${r.date},"${r.description.replace(/"/g, '""')}",${(r.amount / 100).toFixed(2)}`)];
  const result = parseCSV(csv.join('\n'), undefined, false, currency);
  return { ...result, needsMapping: false };
}
