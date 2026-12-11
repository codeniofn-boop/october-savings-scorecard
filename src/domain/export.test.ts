import { describe, expect, it } from 'vitest';
import { csvCell, exportFileName, transactionsCsv } from './export';

describe('Download my data',()=>{
  it('writes a CSV that spreadsheets open safely',()=>{
    const csv=transactionsCsv([
      { date:'2026-09-02', description:'=HYPERLINK("http://x")', merchant:'Loblaws, Queen St', category:'Groceries', amountCents:-12345, currency:'CAD', excluded:false, sample:false },
      { date:'2026-09-01', description:'TRANSFER TO SAVINGS', merchant:'Transfer to savings', category:'Other', amountCents:-50000, currency:'CAD', excluded:true, sample:false },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Date,Description,Store,Category,Amount,Currency,Counted in spending,Sample',
      '2026-09-01,TRANSFER TO SAVINGS,Transfer to savings,Other,-500.00,CAD,No,No',
      '2026-09-02,"\'=HYPERLINK(""http://x"")","Loblaws, Queen St",Groceries,-123.45,CAD,Yes,No',
      '',
    ]);
  });
  it.each([['+1 555','\'+1 555'],['-cmd','\'-cmd'],['@SUM(A1)','\'@SUM(A1)'],['plain','plain'],['a "b"','"a ""b"""']])('csvCell(%s)',(input,output)=>{ expect(csvCell(input)).toBe(output); });
  it('names files by date',()=>{
    const day=new Date(2026,11,10,23,30); // late evening, local time
    expect(exportFileName('everything',day)).toBe('pocketplan-all-data-2026-12-10.json');
    expect(exportFileName('transactions',day)).toBe('pocketplan-transactions-2026-12-10.csv');
  });
});
