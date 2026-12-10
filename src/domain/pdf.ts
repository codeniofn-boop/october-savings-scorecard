import { parseCSV, type Currency, type ParseResult } from './engine';
export async function parsePDF(file: File, currency: Currency = 'USD'): Promise<ParseResult> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});
  const document = await task.promise;
  const lines:string[]=[];
  try { for(let p=1;p<=document.numPages;p++) { const page=await document.getPage(p); const text=await page.getTextContent(); let line=''; let lastY:number|null=null; for(const item of text.items) { if(!('str' in item)) continue; const y=item.transform[5]??0; if(lastY!==null&&Math.abs(y-lastY)>3){lines.push(line);line='';} line+=` ${item.str}`;lastY=y; if(item.hasEOL){lines.push(line);line='';lastY=null;} } if(line)lines.push(line); } }
  finally { await task.destroy(); }
  const csv=['Date,Description,Amount'];
  for(const line of lines){const match=line.trim().match(/^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\s+(.+?)\s+([+-]?(?:C\$|CA\$|US\$|\$)?[\d,]+\.\d{2}|\([\d,]+\.\d{2}\))\s*$/);if(match)csv.push(`${match[1]},"${(match[2]??'').replace(/"/g,'""')}","${match[3]}"`);}
  const result=parseCSV(csv.join('\n'), undefined, false, currency);
  return {...result,needsMapping:result.needsMapping||csv.length<2||lines.some(line=>/^\s*\d{1,2}[/\-]/.test(line)&&!line.match(/\d{4}/))};
}
