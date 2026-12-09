import { mkdirSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
const dir='public/samples';mkdirSync(dir,{recursive:true});
for(let month=7;month<=10;month++) {
 const rows:{date:string;description:string;amount:number}[]=[];
 const add=(day:number,description:string,amount:number)=>rows.push({date:`2026-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`,description,amount});
 add(1,'ACME Payroll',2100);add(15,'ACME Payroll',2100);add(2,'Oak Street Rent',-1450);add(4,'Electric utility',-95);add(5,'Home internet',-65);add(6,'Netflix',month>=9?-19.99:-15.49);add(7,'Spotify',-10.99);add(8,'City Fitness Gym',-49);if(month===9)add(9,'Spotify',-10.99);
 for(let i=0;i<8;i++)add(3+i*3,'Whole Foods Market',-(65+i*2));
 const dining=month===10?7:14;for(let i=0;i<dining;i++)add(1+i*2,'DoorDash',-(25+(i%4)*5));
 for(let i=0;i<12;i++)add(2+i*2,'Neighborhood Coffee',-6.5);
 for(let i=0;i<(month===10?3:6);i++)add(4+i*4,'Amazon',-(45+(i%3)*15));
 for(let i=0;i<8;i++)add(3+i*3,'Uber',-18.5);
 add(12,'CVS Pharmacy',-28);add(20,'Cinema',-32);add(23,'Local Studio',-70);if(month<10)add(26,'Bank late fee',-25);
 add(28,'Transfer to own savings',-200);add(28,'Credit card payment',-450);
 rows.sort((a,b)=>a.date.localeCompare(b.date));
 const signed='Date,Description,Amount\n'+rows.map(r=>`${r.date},${r.description},${r.amount.toFixed(2)}`).join('\n');writeFileSync(`${dir}/2026-${month}-signed.csv`,signed);
 const split='Posting Date,Details,Debit,Credit\n'+rows.map(r=>`${r.date},${r.description},${r.amount<0?(-r.amount).toFixed(2):''},${r.amount>0?r.amount.toFixed(2):''}`).join('\n');writeFileSync(`${dir}/2026-${month}-split.csv`,split);
 const pdf=await PDFDocument.create();const font=await pdf.embedFont(StandardFonts.Helvetica);let page=pdf.addPage([612,792]);let y=750;page.drawText(`SAMPLE STATEMENT | ${month}/2026 | USD`,{x:40,y,size:15,font});y-=32;
 for(const r of rows){if(y<40){page=pdf.addPage([612,792]);y=750;}page.drawText(`${r.date}   ${r.description}   ${r.amount.toFixed(2)}`,{x:40,y,size:10,font});y-=17;}
 writeFileSync(`${dir}/2026-${month}.pdf`,await pdf.save());
}
console.log('Generated four months of two CSV layouts and PDF statements.');
