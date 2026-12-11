import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { displayMerchantName } from './merchant';
import { money, exactMoney, savedCategory, parseCSV, parseDate, parseAmount, maskSensitive, categorize, normalizeMerchant, excluded, deduplicate, buildReport, recurringCharges, scoreCommitments, addMonths, monthsBetween, type Goal, type Mapping } from './engine';
const sample=(month:number)=>parseCSV(readFileSync(`public/samples/2026-${month}-signed.csv`,'utf8'),undefined,true,'CAD').transactions;
const base=[...sample(7),...sample(8),...sample(9)];
const goal:Goal={name:'Buffer',amount:800000,date:'2027-04-01',income:null,startingSavings:120000,currency:'CAD'};
const report=buildReport(base,goal);
const mapping:Mapping={date:'Date',description:'Description',amount:'Amount',debit:'',credit:'',dateOrder:'DMY',expensePositive:false};
describe('Local statement parsing and privacy',()=>{
 it('detects the signed amount CSV layout',()=>{const result=parseCSV(readFileSync('public/samples/2026-7-signed.csv','utf8'));expect(result.needsMapping).toBe(false);expect(result.transactions).toHaveLength(63);expect(result.transactions[0]?.amount).toBe(250000);});
 it('detects separate debit and credit columns with matching totals',()=>{const result=parseCSV(readFileSync('public/samples/2026-7-split.csv','utf8'));expect(result.needsMapping).toBe(false);expect(result.transactions.map(t=>t.amount)).toEqual(sample(7).map(t=>t.amount));});
 it('asks for mapping rather than guessing missing columns',()=>{expect(parseCSV('When,What,Value\n2026-07-01,Cafe,12').needsMapping).toBe(true);});
 it('asks for confirmation on ambiguous day and month order',()=>{expect(parseCSV('Date,Description,Amount\n01/02/2026,Cafe,-12').needsMapping).toBe(true);});
 it('applies the user confirmed day-first date order',()=>{const result=parseCSV('Date,Description,Amount\n01/02/2026,Cafe,-12',mapping);expect(result.transactions[0]?.date).toBe('2026-02-01');expect(result.needsMapping).toBe(false);});
 it('applies positive-spending sign conventions',()=>{const result=parseCSV('Date,Description,Amount\n2026-07-01,Cafe,12',{...mapping,expensePositive:true});expect(result.transactions[0]?.amount).toBe(-1200);});
 it('does not silently import invalid dates',()=>{const result=parseCSV('Date,Description,Amount\n2026-02-30,Cafe,-12');expect(result.transactions).toHaveLength(0);expect(result.rejected).toBe(1);expect(result.needsMapping).toBe(true);});
 it('rejects invalid numeric text',()=>{expect(parseAmount('12 dollars')).toBeNull();expect(parseAmount('12.333')).toBeNull();});
 it('parses parentheses and separators in integer cents',()=>{expect(parseAmount('($1,234.56)')).toBe(-123456);});
 it('supports two-digit years without using local timezone',()=>{expect(parseDate('12/31/26')).toBe('2026-12-31');});
 it('masks full card and account numbers before parsed transactions are stored',()=>{const result=parseCSV('Date,Description,Amount\n2026-07-01,Card 4111 1111 1111 1111 Cafe,-12');expect(result.transactions[0]?.description).toBe('Card [masked] Cafe');expect(JSON.stringify(result.transactions)).not.toContain('4111');expect(maskSensitive('Account 123456789012')).toBe('Account [masked]');});
 it('categorizes unmatched merchants as other',()=>{expect(categorize('Local Studio')).toBe('other');});
 it('categorizes Canadian Metro grocery spending separately from transit',()=>{expect(categorize('Metro Ontario')).toBe('groceries');expect(categorize('TTC transit')).toBe('transport');});
 it('excludes own transfers and credit card payments',()=>{expect(excluded('Transfer to own savings')).toBe(true);expect(excluded('Credit card payment')).toBe(true);expect(excluded('Neighborhood Coffee')).toBe(false);});
});
describe('De-duplication and recurring charges',()=>{
 it('removes overlapping uploads by deterministic occurrence-aware ID',()=>{expect(deduplicate(base,sample(7))).toHaveLength(191);});
 it('retains two genuinely identical rows within one statement',()=>{const rows=parseCSV('Date,Description,Amount\n2026-07-01,Cafe,-12\n2026-07-01,Cafe,-12').transactions;expect(rows).toHaveLength(2);expect(rows[0]?.id).not.toBe(rows[1]?.id);expect(deduplicate(rows,rows)).toHaveLength(2);});
 it('detects a recurring subscription price increase of $2.00',()=>{const netflix=recurringCharges(base).find(c=>c.merchant==='netflix');expect(netflix?.increase).toBe(200);expect(netflix?.amount).toBe(2099);expect(netflix?.months).toBe(3);});
 it('flags Spotify charged twice in September',()=>{expect(recurringCharges(base).find(c=>c.merchant==='spotify')?.duplicate).toBe(true);});
 it('does not label frequent coffee purchases as monthly bills',()=>{expect(recurringCharges(base).some(c=>c.merchant==='ossington coffee roasters'||c.merchant==='tim hortons')).toBe(false);});
});
describe('Exact sample report calculations',()=>{
 it('averages three calendar months',()=>{expect(report.months).toBe(3);expect(monthsBetween('2026-07','2026-09')).toBe(3);});
 it('computes average income of $5,010: two $2,500 paydays a month and one $30 e-Transfer back',()=>expect(report.income).toBe(501000));
 it('excludes $750 per month in transfers and payments from spending',()=>{expect(report.spending).toBe(426760);expect(report.leftover).toBe(74240);});
 it('calculates each month independently',()=>expect(report.monthly.map(m=>m.saved)).toEqual([74251,76838,71631]));
 it('applies income override consistently in report and monthly savings',()=>{const r=buildReport(base,{...goal,income:600000});expect(r.income).toBe(600000);expect(r.leftover).toBe(173240);expect(r.monthly[0]?.saved).toBe(174251);});
 it('splits fixed and flexible categories with concrete totals',()=>{expect(report.fixed).toBe(244419);expect(report.flexible).toBe(182339);expect(report.byCategory.find(c=>c.category==='housing')?.monthly).toBe(215000);});
 it('finds the amount required for the goal and remaining monthly gap',()=>{expect(report.required).toBe(97143);expect(report.gap).toBe(22903);});
 it('finds purchases under $15, not including $15',()=>{expect(report.smallMonthly).toBe(9437);expect(report.smallCount).toBe(14);});
 it('counts payday windows once even if deposits overlap',()=>expect(report.afterPayday).toBe(327555));
 it('calculates fees and interest',()=>expect(report.fees).toBe(1695));
 it('calculates spending by weekday in UTC',()=>{expect(report.weekday.find(d=>d.name==='Sun')?.total).toBe(34449);});
 it('reports category month-over-month change',()=>{expect(report.categoryChanges.find(c=>c.category==='subscriptions')?.change).toBe(1399);});
 it('ranks top merchants by total and frequency separately',()=>{expect(report.topMerchants[0]?.name).toBe('e-Transfers and personal payments');expect(report.topMerchants[0]?.total).toBe(658750);expect(report.frequentMerchants[0]?.name).toBe('DoorDash');expect(report.frequentMerchants[0]?.count).toBe(30);});
 it('suggests reducing dining from 26 to 13 purchases, saving $265.04',()=>{const dining=report.plan.find(c=>c.id==='dining');expect(dining?.baseline).toBe(26);expect(dining?.target).toBe(13);expect(dining?.savings).toBe(26504);});
 it('limits ranked savings suggestions to 3–5 and checks whether they close the gap',()=>{expect(report.plan).toHaveLength(5);expect(report.planSavings).toBe(48018);expect(report.leftover+report.planSavings).toBeGreaterThanOrEqual(report.required);expect(report.projected).toBe('2027-03-01');});
 it('does not project a date when there is no positive savings capacity',()=>{const r=buildReport(base,{...goal,income:1});expect(r.projected).toBeNull();});
 it('handles year rollover when calculating projected dates',()=>expect(addMonths('2026-12',2)).toBe('2027-02-01'));
});
describe('October commitment scorecard',()=>{
 const commitments=report.plan.slice(0,3).map(c=>({...c,currency:'CAD' as const,startedMonth:'2026-10'}));const score=scoreCommitments([...base,...sample(10)],commitments,goal,'2026-10');
 it('marks dining partly met with 19 purchases against target 13',()=>{expect(score.results.find(c=>c.id==='dining')?.actual).toBe(19);expect(score.results.find(c=>c.id==='dining')?.status).toBe('partly met');});
 it('marks shopping met with 3 purchases against target 4',()=>{expect(score.results.find(c=>c.id==='shopping')?.actual).toBe(3);expect(score.results.find(c=>c.id==='shopping')?.status).toBe('met');});
 it('marks transport missed with 8 purchases against target 5',()=>{expect(score.results.find(c=>c.id==='transport')?.actual).toBe(8);expect(score.results.find(c=>c.id==='transport')?.status).toBe('missed');});
 it('calculates actual savings rather than estimated commitment savings',()=>expect(score.saved).toBe(124573));
 it('adds actual savings since starting to starting balance',()=>expect(score.cumulative).toBe(244573));
 it('updates goal projection using actual monthly savings',()=>expect(score.projected).toBe('2027-03-01'));
 it('compares monetary commitment targets with actual category spend',()=>{const fee=report.plan.find(c=>c.id==='fees');if(!fee)throw new Error('Missing fee commitment');const actual=scoreCommitments([...base,...sample(10)],[{...fee,currency:'CAD',startedMonth:'2026-10'}],goal,'2026-10');expect(actual.results[0]?.actual).toBe(0);expect(actual.results[0]?.status).toBe('met');});
});

describe('Canadian statement merchants', () => {
  it('cleans names into one store identity', async () => {
    const { normalizeMerchant: n, categorize: c } = await import('./engine');
    expect(n('Online Jul Uber Canada Ubertrip On')).toBe('uber');
    expect(n('Online Aug Uber Trip Help Uber On')).toBe('uber');
    expect(n('UBER EATS HELP.UBER.COM ON')).toBe('uber eats');
    expect(n('TIM HORTONS #10234 TORONTO ON')).toBe('tim hortons');
    expect(n('TIMS 4421 MISSISSAUGA ON')).toBe('tim hortons');
    expect(n("MAC'S CONVENIENCE 123 TORONTO ON")).toBe('mac s convenience');
    expect(n('MAC S CONVENIEN')).toBe('mac s convenience');
    expect(n('IDP AUG 05 PIZZA PIZZA 123 NORTH YORK ON')).toBe('pizza pizza');
    expect(c('SEOUL KOREAN BBQ TORONTO ON')).toBe('dining');
    expect(c('HASTY MARKET 22 TORONTO ON')).toBe('groceries');
    expect(c('CIRCLE K 1234 OTTAWA ON')).toBe('groceries');
    expect(c('DOLLARAMA #1234 TORONTO ON')).toBe('shopping');
    expect(c('SHOPPERS DRUG MART #123 TORONTO ON')).toBe('health');
    expect(c("MARY BROWN'S 55 BRAMPTON ON")).toBe('dining');
  });
  it('merges both Uber descriptions into one transit suggestion', async () => {
    const { parseCSV } = await import('./engine');
    const { buildQuarterlyReport } = await import('./quarterly');
    const csv = ['Date,Description,Amount', ...['07','08','09'].flatMap(m => [`2026-${m}-03,Online Jul Uber Canada Ubertrip On,-25.00`, `2026-${m}-10,Online Aug Uber Trip Help Uber On,-30.00`, `2026-${m}-17,Online Jul Uber Canada Ubertrip On,-22.00`])].join('\n');
    const rows = parseCSV(csv, { date: 'Date', description: 'Description', amount: 'Amount', debit: '', credit: '', dateOrder: 'MDY', expensePositive: false }, false, 'CAD').transactions;
    const report = buildQuarterlyReport(rows, { name: 'Goal', amount: 100000, date: '2027-06-01', income: null, startingSavings: 0, currency: 'CAD' });
    expect(report.merchantGroups.map(g => g.name)).toEqual(['Uber']);
    expect(report.suggestions.filter(s => s.alternative === 'transit')).toHaveLength(1);
  });
  it('flags a report when more than 30% is Other', async () => {
    const { otherShareTooHigh } = await import('./quarterly');
    expect(otherShareTooHigh(31, 100)).toBe(true);
    expect(otherShareTooHigh(30, 100)).toBe(false);
  });
});

describe('Real Canadian statement lines',()=>{
  it.each([
    ['AMZN MKTP CA*2K3J45 WWW.AMAZON.CA ON','amazon','shopping'],
    ['SQ *BLUE BOTTLE COFFEE','blue bottle coffee','dining'],
    ['PAYPAL *STEAMGAMES 4029357733','steamgames','other'],
    ['PRESTO FARE/K3F7 TORONTO ON','presto','transport'],
    ['COMPASS VANCOUVER BC','compass','transport'],
    ['A&W #1234 MISSISSAUGA ON','a and w','dining'],
    ['AMAZON PRIME*AB12C ON','amazon prime','subscriptions'],
  ])('%s → %s (%s)',(line,merchant,category)=>{
    expect(normalizeMerchant(line)).toBe(merchant);
    expect(categorize(line)).toBe(category);
  });
  it('keeps short rule words from matching inside other words',()=>{
    expect(categorize('INTERAC E-TRANSFER')).not.toBe('fees');
    expect(categorize('TORRENT HOBBY SHOP')).not.toBe('housing');
    expect(categorize('OAK STREET RENT')).toBe('housing');
    expect(categorize('BANK NSF FEE')).toBe('fees');
  });
});

describe('Merchant display names',()=>{
  it.each([
    ['doordash',undefined,'DoorDash'],['cvs pharmacy',undefined,'CVS Pharmacy'],['mcdonald s',undefined,"McDonald's"],['a and w',undefined,'A&W'],
    ['7 eleven',undefined,'7-Eleven'],['harvey s',undefined,"Harvey's"],['whole foods market',undefined,'Whole Foods Market'],['bank late fee','fees','Bank late fee'],
    ['bank of montreal',undefined,'Bank of Montreal'],
  ])('%s → %s',(name,category,shown)=>{ expect(displayMerchantName(name,category)).toBe(shown); });
  it('cleans real lines to the brand',()=>{
    expect(normalizeMerchant('MCDONALD\'S #40123 TORONTO ON')).toBe('mcdonald s');
    expect(normalizeMerchant('7-ELEVEN STORE 3345 VANCOUVER BC')).toBe('7 eleven');
    expect(normalizeMerchant('DD *DOORDASH PIZZAPIZZ')).toBe('doordash');
  });
});

describe('Money formats',()=>{
  it('shows totals in whole dollars and single purchases to the cent',()=>{
    expect(money(123456,'USD')).toBe('$1,235');
    expect(exactMoney(425,'CAD')).toBe('$4.25');
    expect(exactMoney(-12345678,'USD')).toBe('-$123,456.78');
  });
});

describe('More bank date and amount formats',()=>{
  it.each([['1 Sep 2026','2026-09-01'],['01-Sep-2026','2026-09-01'],['Sep 1, 2026','2026-09-01'],['September 1, 2026','2026-09-01'],['Sept. 30, 2026','2026-09-30'],['20260901','2026-09-01'],['31 Feb 2026',null],['1 Foo 2026',null],['Septembre 1, 2026',null]])('%s → %s',(input,date)=>{ expect(parseDate(input)).toBe(date); });
  it.each([['12.34-',-1234],['12.34 DR',-1234],['12.34 CR',1234],['1,234.56 CR',123456],['-1,234.56',-123456],['abc-',null]])('%s → %s',(input,cents)=>{ expect(parseAmount(input)).toBe(cents); });
});

describe('Person-to-person payments',()=>{
  it.each(['E-TRANSFER SENT JOHN SMITH','INTERAC E-TRF JANE DOE 123456','SEND E-TFR ***ABC MARIA GARCIA','e-Transfer sent Robert Jones','ZELLE TO ROBERT JONES','VENMO PAYMENT KIM LEE','CASH APP*ALEX PARK'])('%s never keeps the person\'s name',line=>{
    expect(normalizeMerchant(line)).toBe('personal transfers');
    expect(excluded(line)).toBe(false);
  });
  it('still excludes transfers between your own accounts and card payments',()=>{
    for (const line of ['TRANSFER TO SAVINGS','ONLINE TRANSFER FROM 1234','CREDIT CARD PAYMENT','PAYMENT THANK YOU']) expect(excluded(line)).toBe(true);
  });
  it('keeps Interac debit purchases as the store',()=>{
    expect(normalizeMerchant('INTERAC PURCHASE LOBLAWS')).not.toBe('personal transfers');
  });
  it('counts sent e-Transfers as spending, and rent e-Transfers as housing',()=>{
    const r=parseCSV('Date,Description,Amount\n2026-09-01,E-TRANSFER SENT JOHN SMITH,-1450.00\n2026-09-02,E-TRANSFER RENT SEPT,-1450.00\n2026-09-03,E-TRANSFER RECEIVED AMY,50.00\n',undefined,false,'CAD');
    expect(r.transactions.map(t=>[t.merchant,t.category,t.excluded])).toEqual([['personal transfers','other',false],['personal transfers','housing',false],['personal transfers','income',false]]);
    expect(JSON.stringify(r.transactions.map(t=>t.merchant))).not.toMatch(/john|smith|amy/i);
  });
});

import { scorecardKey } from './engine';
describe('Scorecard saving',()=>{
  const score={ saved:74700, cumulative:120000, projected:'2027-04', adjustment:'Keep going.', results:[{id:'b',actual:3,status:'met'},{id:'a',actual:12000,status:'partly met'}] };
  it('treats a reloaded scorecard as unchanged, so it is not saved again',()=>{
    const fromDatabase={ ...score, projected:'2027-04-01', results:[{id:'a',actual:12000,status:'partly met',title:'x'},{id:'b',actual:3,status:'met'}] };
    expect(scorecardKey('2026-10-01',fromDatabase)).toBe(scorecardKey('2026-10',score));
  });
  it('notices when a number changes',()=>{
    expect(scorecardKey('2026-10',{...score,saved:74800})).not.toBe(scorecardKey('2026-10',score));
    expect(scorecardKey('2026-10',{...score,results:[{id:'a',actual:12000,status:'met'},{id:'b',actual:3,status:'met'}]})).not.toBe(scorecardKey('2026-10',score));
  });
});

describe('Saved rows from before the e-Transfer rule', () => {
  it('moves a sent e-Transfer saved as a fee to the current category', () => {
    expect(savedCategory('INTERAC E TRANSFER SENT', -2500, 'fees')).toBe('other');
    expect(savedCategory('E-TRANSFER SENT LANDLORD RENT', -145000, 'fees')).toBe('housing');
  });
  it('leaves received e-Transfers and ordinary rows alone', () => {
    expect(savedCategory('E TRANSFER RECEIVED', 4000, 'income')).toBe('income');
    expect(savedCategory('MONTHLY ACCOUNT FEE', -1695, 'fees')).toBe('fees');
    expect(savedCategory('LOBLAWS 1234', -8210, 'groceries')).toBe('groceries');
  });
});

describe('Credit card files that show purchases as positive numbers (PP-005)',()=>{
  const card='Date,Description,Amount\n2026-09-02,LOBLAWS 1029,82.10\n2026-09-03,TIM HORTONS #123,4.25\n2026-09-05,AMAZON.CA,35.99\n2026-09-08,SHELL C12345,60.00\n2026-09-12,NETFLIX.COM,16.49\n2026-09-14,AMAZON.CA REFUND,-12.00\n2026-09-15,PAYMENT - THANK YOU,-500.00\n';
  it('asks about the sign and treats purchases as spending by default',()=>{
    const r=parseCSV(card,undefined,false,'CAD');
    expect(r.positivePurchases).toBe(true);expect(r.mapping.expensePositive).toBe(true);expect(r.needsMapping).toBe(false);
    expect(r.transactions.map(t=>[t.description,t.amount])).toEqual([['LOBLAWS 1029',-8210],['TIM HORTONS #123',-425],['AMAZON.CA',-3599],['SHELL C12345',-6000],['NETFLIX.COM',-1649],['AMAZON.CA REFUND',1200],['PAYMENT - THANK YOU',50000]]);
    expect(r.transactions.slice(0,4).map(t=>t.category)).toEqual(['groceries','dining','shopping','transport']);expect(r.transactions[5]?.category).toBe('shopping');
    expect(r.transactions.find(t=>t.description.startsWith('PAYMENT'))?.excluded).toBe(true);
  });
  it('keeps the file as written when the user answers no',()=>{
    const first=parseCSV(card,undefined,false,'CAD');const r=parseCSV(card,{...first.mapping,expensePositive:false},false,'CAD');
    expect(r.transactions[0]?.amount).toBe(8210);expect(r.transactions[5]?.amount).toBe(-1200);expect(r.needsMapping).toBe(false);expect(r.positivePurchases).toBe(false);
  });
  it('does not ask about a Canadian chequing file with mixed signs',()=>{
    const r=parseCSV('Date,Description,Amount\n2026-09-01,PAYROLL DEPOSIT ACME,2100.00\n2026-09-02,LOBLAWS 1029,-82.10\n2026-09-03,E-TRANSFER RECEIVED AMY,50.00\n2026-09-04,TIM HORTONS,-4.25\n2026-09-05,ROGERS,-95.00\n',undefined,false,'CAD');
    expect(r.positivePurchases).toBe(false);expect(r.mapping.expensePositive).toBe(false);expect(r.needsMapping).toBe(false);expect(r.transactions.map(t=>t.amount)).toEqual([210000,-8210,5000,-425,-9500]);
  });
  it('does not ask about a file of deposits',()=>{
    const r=parseCSV('Date,Description,Amount\n2026-09-01,PAYROLL DEPOSIT ACME,2100.00\n2026-09-15,PAYROLL DEPOSIT ACME,2100.00\n2026-09-20,E-TRANSFER RECEIVED AMY,50.00\n2026-09-30,INTEREST PAID,1.25\n',undefined,false,'CAD');
    expect(r.positivePurchases).toBe(false);expect(r.transactions.every(t=>t.amount>0)).toBe(true);
  });
  it('imports every sample statement exactly as before, with no question',()=>{
    for (const month of [7,8,9,10]) for (const kind of ['signed','split']) { const r=parseCSV(readFileSync(`public/samples/2026-${month}-${kind}.csv`,'utf8')); expect(r.positivePurchases).toBe(false); expect(r.needsMapping).toBe(false); expect(r.noHeader).toBe(false); }
    const july=parseCSV(readFileSync('public/samples/2026-7-signed.csv','utf8'));expect(july.transactions).toHaveLength(63);expect(july.mapping.expensePositive).toBe(false);expect(july.transactions.map(t=>t.amount)).toEqual(sample(7).map(t=>t.amount));
  });
});

describe('CSV files with no header row (PP-006)',()=>{
  const rbc='09/05/2026,LOBLAWS 1029,-82.10,,\n09/06/2026,TIM HORTONS,-4.25,,\n09/07/2026,PAYROLL DEPOSIT,2100.00,,\n';
  it('keeps the first row as a transaction and numbers the columns',()=>{
    const r=parseCSV(rbc,undefined,false,'CAD');
    expect(r.noHeader).toBe(true);expect(r.headers).toEqual(['Column 1','Column 2','Column 3','Column 4','Column 5']);expect(r.rows).toHaveLength(3);expect(r.needsMapping).toBe(true);
    expect(r.mapping).toMatchObject({date:'Column 1',description:'Column 2',amount:'Column 3',debit:'',credit:''});
    expect(r.transactions.map(t=>t.description)).toEqual(['LOBLAWS 1029','TIM HORTONS','PAYROLL DEPOSIT']);
  });
  it('imports all rows once the user confirms the numbered columns',()=>{
    const r=parseCSV(rbc,parseCSV(rbc).mapping,false,'CAD');
    expect(r.needsMapping).toBe(false);expect(r.rejected).toBe(0);expect(r.transactions.map(t=>[t.date,t.amount])).toEqual([['2026-09-05',-8210],['2026-09-06',-425],['2026-09-07',210000]]);
  });
  it('guesses separate debit and credit columns, not the balance',()=>{
    const r=parseCSV('09/05/2026,LOBLAWS 1029,82.10,,1234.56\n09/07/2026,PAYROLL DEPOSIT,,2100.00,3334.56\n',undefined,false,'CAD');
    expect(r.noHeader).toBe(true);expect(r.mapping).toMatchObject({date:'Column 1',description:'Column 2',amount:'',debit:'Column 3',credit:'Column 4'});
    expect(r.transactions.map(t=>t.amount)).toEqual([-8210,210000]);
  });
  it('still reads a normal header row as column names',()=>{
    const r=parseCSV('Date,Description,Amount\n2026-09-05,LOBLAWS 1029,-82.10\n');expect(r.noHeader).toBe(false);expect(r.headers).toEqual(['Date','Description','Amount']);expect(r.transactions).toHaveLength(1);
  });
  it('asks about the sign on a headerless card file of positive purchases',()=>{
    const r=parseCSV('2026-09-02,LOBLAWS 1029,82.10\n2026-09-03,TIM HORTONS,4.25\n2026-09-05,AMAZON.CA,35.99\n',undefined,false,'CAD');
    expect(r.noHeader).toBe(true);expect(r.positivePurchases).toBe(true);expect(r.transactions.map(t=>t.amount)).toEqual([-8210,-425,-3599]);
  });
});

describe('Brand spellings in the Canadian sample',()=>{
  it('shows GoodLife Fitness with its own capitals',()=>{expect(displayMerchantName('goodlife fitness','subscriptions')).toBe('GoodLife Fitness');});
});
