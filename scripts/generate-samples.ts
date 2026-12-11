// Generates the "Try with sample data" statements in public/samples: a made-up Toronto renter's
// chequing account in Canadian dollars, July to October 2026 (October is the "fourth month" check-in).
// Every name, amount and balance is fictional. Run from the repository root:
//   node scripts/generate-samples.ts
// (Node 22.18+ runs TypeScript directly.) It writes, for each month, a signed-amount CSV, a split
// debit/credit CSV and a text PDF laid out like a Canadian bank statement. Tests in
// src/domain/samples.test.ts, engine.test.ts and profile.test.ts check the output, so regenerate and
// update those exact figures together.
import { mkdirSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';

interface Row { date: string; description: string; cents: number }

const dir = 'public/samples';
const pick = <T>(list: readonly T[], i: number) => list[i % list.length]!;
const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const lastDay = (month: number) => new Date(Date.UTC(2026, month, 0)).getUTCDate();

// Amounts in cents. Spending is negative, money in is positive.
function statement(month: number): Row[] {
  const rows: Row[] = [];
  const add = (day: number, description: string, cents: number) => rows.push({ date: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, description, cents });
  const m = month - 7; // 0 = July … 3 = October
  const october = month === 10;

  // Pay, rent and bills.
  add(1, 'PAYROLL DEPOSIT NORTHWIND LOGISTICS', 250000);
  add(15, 'PAYROLL DEPOSIT NORTHWIND LOGISTICS', 250000);
  add(1, 'E-TRANSFER SENT M OKAFOR RENT', -215000);
  add(5, 'ROGERS COMMUNICATIONS', -11865);
  add(6, 'NETFLIX.COM', month >= 9 ? -2099 : -1899); // price rise from September
  add(7, 'SPOTIFY', -1199);
  if (month === 9) add(9, 'SPOTIFY', -1199); // charged twice in September
  add(8, 'GOODLIFE FITNESS', -5499);
  add(18, 'TORONTO HYDRO-ELECTRIC', -[6842, 7410, 6137, 5520][m]!);
  if (!october) add(26, 'MONTHLY BANK FEE', -1695); // waived in October
  add(22, 'CREDIT CARD PAYMENT', -45000);
  add(28, 'TRANSFER TO SAVINGS ACCOUNT', -30000);

  // Groceries: Loblaws, No Frills and Metro, eight shops a month.
  const loblaws = [[11248, 9873, 12631], [10582, 11917, 9645], [12044, 10236, 11389], [10918, 9784, 11502]][m]!;
  const noFrills = [[6421, 7835, 5912], [7208, 6157, 8034], [6689, 7412, 6045], [7120, 6398, 6911]][m]!;
  const metro = [[4387, 5129], [3956, 4810], [5263, 4472], [4605, 3988]][m]!;
  [3, 13, 24].forEach((day, i) => add(day, 'LOBLAWS #1032 TORONTO ON', -loblaws[i]!));
  [6, 17, 28].forEach((day, i) => add(day, 'NO FRILLS #3471 TORONTO ON', -noFrills[i]!));
  [10, 21].forEach((day, i) => add(day, 'METRO #612 TORONTO ON', -metro[i]!));

  // Delivery: mostly in the days after payday. Half as many orders in October.
  const doorDash = ['DOORDASH*COLLEGE ST PIZZA', 'DOORDASH*ANNEX PHO', 'DOORDASH*QUEEN SHAWARMA'];
  const doorDashCents = [3475, 2890, 4235, 3160, 2715, 3890, 4620, 3045, 2980, 3710];
  (october ? [2, 5, 15, 18, 24] : [1, 2, 4, 5, 8, 11, 15, 16, 18, 24]).forEach((day, i) => add(day, pick(doorDash, i + m), -pick(doorDashCents, i + m)));
  const skipCents = [2865, 3340, 2590, 3115];
  (october ? [16, 29] : [9, 16, 22, 29]).forEach((day, i) => add(day, 'SKIP THE DISHES', -pick(skipCents, i + m)));

  // Coffee: Tim Hortons and a local roaster.
  [2, 7, 12, 16, 20, 27].forEach((day, i) => add(day, 'TIM HORTONS #2241 TORONTO ON', -pick([347, 289, 512, 347, 638, 415], i + m)));
  [4, 9, 14, 18, 23, 30].forEach((day, i) => add(day, 'OSSINGTON COFFEE ROASTERS TORONTO ON', -pick([625, 575, 690, 625, 740, 575], i + m)));

  // Getting around: PRESTO top-ups for the TTC, and some Uber rides.
  add(4, 'PRESTO AUTOLOAD', -4000);
  add(19, 'PRESTO AUTOLOAD', -5000);
  [3, 5, 11, 16, 19, 25].forEach((day, i) => add(day, 'UBER CANADA/UBERTRIP TORONTO ON', -pick([1842, 2375, 1460, 3175, 2210, 1695], i + m)));

  // Shopping and everything else.
  const amazonCents = [4799, 2399, 8947, 3612, 5525, 2899];
  (october ? [5, 16, 23] : [2, 5, 16, 19, 23, 27]).forEach((day, i) => add(day, i % 2 ? 'AMZN MKTP CA' : 'AMAZON.CA', -pick(amazonCents, i + m)));
  add([12, 21, 9, 14][m]!, 'SHOPPERS DRUG MART #0812 TORONTO ON', -[3418, 2765, 4120, 3088][m]!);
  add([18, 29, 13, 25][m]!, 'CINEPLEX CINEMAS TORONTO ON', -[3850, 2975, 4210, 3850][m]!);
  if (!october) add([4, 15, 26][m]!, 'OSSINGTON BARBER CO TORONTO ON', -4600);

  // e-Transfers with friends; one pays half back in August.
  if (month === 7) add(12, 'E-TRANSFER SENT PRIYA S', -3500);
  if (month === 8) { add(9, 'E-TRANSFER SENT JORDAN L', -6000); add(12, 'E-TRANSFER RECEIVED JORDAN L', 3000); }
  if (month === 9) add(20, 'E-TRANSFER SENT CHRIS T', -4250);
  if (month === 10) add(11, 'E-TRANSFER SENT JORDAN L', -2500);

  // Date order; within a day, money in first (as banks list it).
  return rows.map((row, i) => ({ row, i })).sort((a, b) => a.row.date.localeCompare(b.row.date) || Number(a.row.cents < 0) - Number(b.row.cents < 0) || a.i - b.i).map(({ row }) => row);
}

const plain = (cents: number) => (cents / 100).toFixed(2);
const grouped = (cents: number) => (cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const csvCell = (text: string) => /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;

async function writePDF(month: number, rows: Row[], opening: number) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Sample statement ${monthNames[month - 1]} 2026 (fictional)`);
  const issued = new Date(Date.UTC(2026, month, 2)); // fixed dates keep the file identical on every run
  pdf.setCreationDate(issued);
  pdf.setModificationDate(issued);
  pdf.setProducer('Pocketplan sample generator');
  pdf.setCreator('scripts/generate-samples.ts');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const size = 9, step = 13, top = 600, bottom = 70;
  const columns = { date: 40, description: 92, withdrawals: 420, deposits: 492, balance: 570 };
  const right = (page: PDFPage, text: string, edge: number, y: number, f: PDFFont = font) => page.drawText(text, { x: edge - f.widthOfTextAtSize(text, size), y, size, font: f });
  const linesPerPage = Math.floor((top - bottom) / step) + 1;
  const pageCount = Math.ceil((rows.length + 2) / linesPerPage); // rows plus the opening and closing balance lines
  const name = monthNames[month - 1]!;
  let balance = opening;
  let page!: PDFPage, y = 0, lastDate = '';
  const newPage = (number: number) => {
    page = pdf.addPage([612, 792]);
    page.drawText('SAMPLE CHEQUING ACCOUNT', { x: 40, y: 740, size: 15, font: bold });
    page.drawText('Fictional sample for trying Pocketplan. Not a real bank, person or account.', { x: 40, y: 722, size: 9, font });
    if (number === 1) {
      page.drawText(`Statement period: ${name} 1, 2026 to ${name} ${lastDay(month)}, 2026`, { x: 40, y: 698, size: 10, font });
      page.drawText('Currency: Canadian dollars (CAD)', { x: 40, y: 684, size: 10, font });
    }
    const header = top + 24;
    page.drawText('Date', { x: columns.date, y: header, size, font: bold });
    page.drawText('Description', { x: columns.description, y: header, size, font: bold });
    right(page, 'Withdrawals ($)', columns.withdrawals, header, bold);
    right(page, 'Deposits ($)', columns.deposits, header, bold);
    right(page, 'Balance ($)', columns.balance, header, bold);
    page.drawText(`Page ${number} of ${pageCount}`, { x: 40, y: 40, size: 8, font });
    y = top; lastDate = '';
  };
  newPage(1);
  page.drawText('Opening balance', { x: columns.description, y, size, font });
  right(page, grouped(balance), columns.balance, y);
  y -= step;
  for (const row of rows) {
    if (y < bottom) newPage(pdf.getPageCount() + 1);
    balance += row.cents;
    // Like most Canadian bank statements, the date is printed once per day.
    if (row.date !== lastDate) page.drawText(`${name} ${Number(row.date.slice(8))}`, { x: columns.date, y, size, font });
    lastDate = row.date;
    page.drawText(row.description, { x: columns.description, y, size, font });
    right(page, grouped(Math.abs(row.cents)), row.cents < 0 ? columns.withdrawals : columns.deposits, y);
    right(page, grouped(balance), columns.balance, y);
    y -= step;
  }
  if (y < bottom) newPage(pdf.getPageCount() + 1);
  page.drawText('Closing balance', { x: columns.description, y, size, font });
  right(page, grouped(balance), columns.balance, y);
  if (pdf.getPageCount() !== pageCount) throw new Error(`Expected ${pageCount} pages, made ${pdf.getPageCount()}`);
  writeFileSync(`${dir}/2026-${month}.pdf`, await pdf.save({ useObjectStreams: false }));
  return balance;
}

mkdirSync(dir, { recursive: true });
let balance = 284612; // opening balance on July 1
for (const month of [7, 8, 9, 10]) {
  const rows = statement(month);
  writeFileSync(`${dir}/2026-${month}-signed.csv`, ['Date,Description,Amount', ...rows.map(r => `${r.date},${csvCell(r.description)},${plain(r.cents)}`)].join('\n') + '\n');
  writeFileSync(`${dir}/2026-${month}-split.csv`, ['Posting Date,Details,Debit,Credit', ...rows.map(r => `${r.date},${csvCell(r.description)},${r.cents < 0 ? plain(-r.cents) : ''},${r.cents > 0 ? plain(r.cents) : ''}`)].join('\n') + '\n');
  balance = await writePDF(month, rows, balance);
  console.log(`2026-${month}: ${rows.length} rows, closing balance ${plain(balance)}`);
}
