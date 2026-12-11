import { describe, expect, it } from 'vitest';
import { buildQuarterlyReport } from './quarterly';
import { narrativeInput, narrativeInputSchema, narrativeLimits, templateNarrative, validateNarrative, narrativeRequest, reportIsSample, type NarrativeInput } from './narrative';
import type { Transaction } from './engine';
import { formatNarrativeText, reportMoney, storeName } from './narrative-grounding';
const goal = { name:'Goal',amount:100000,date:'2027-01-01',income:null,startingSavings:0,currency:'CAD' as const };
const rows:Transaction[] = ['2026-01','2026-02','2026-03'].flatMap((month,i)=>[1,2].map(day=>({id:`${i}-${day}`,date:`${month}-0${day}`,merchant:'loblaws',description:'LOBLAWS RAW DESCRIPTION SENTINEL 1234567890123456 user@example.com M5V 2T6',amount:-10000,currency:'CAD',category:'groceries',excluded:false,sample:false})));
export const fixtureInput = ():NarrativeInput => narrativeInput(buildQuarterlyReport(rows,goal),'Toronto',[{id:'way/1',name:'No Frills',kind:'groceries',lat:43,lon:-79,address:'M5V 2T6',distanceKm:1,url:'https://www.openstreetmap.org/way/1',usuallyCheaper:true}]);
describe('Private grounded quarterly narratives',()=>{
  it('sends exact category aggregates and ranked savings rather than raw rows',()=>{
    const input=fixtureInput();
    expect(input.categoryTotals.find(c=>c.category==='groceries')).toMatchObject({totalCents:60000,monthlyAverageCents:20000});
    expect(input.merchantTotals[0]?.merchant).toBe('Loblaws');
    const sent=JSON.stringify(narrativeRequest(input));
    for(const forbidden of ['RAW DESCRIPTION SENTINEL','1234567890123456','user@example.com','M5V 2T6','description','account_number','postalCode']) expect(sent).not.toContain(forbidden);
    expect(input.nearbyPlaces).toEqual([{name:'No Frills',kind:'groceries',distanceKm:1,usuallyCheaper:true,priceStatus:'check current price'}]);
  });
  it('rejects extra raw transaction or email fields at the input boundary',()=>{
    expect(narrativeInputSchema.safeParse({...fixtureInput(),transactions:rows}).success).toBe(false);
    expect(narrativeInputSchema.safeParse({...fixtureInput(),email:'private@example.com'}).success).toBe(false);
  });
  it.each(['M5V 2T6','90210','private@example.com','1234567890123456'])('rejects private city content %s',city=>{
    expect(narrativeInputSchema.safeParse({...fixtureInput(),city}).success).toBe(false);
  });
  it('accepts the grounded template without changing any calculations',()=>{
    const input=fixtureInput();
    expect(validateNarrative(templateNarrative(input),input)).toEqual(templateNarrative(input));
  });
  it('rejects an invented dollar amount',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    report.summary=['Save CAD $9999.99 this month.'];
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('rejects an unsupplied merchant',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    const action=report.actions[0];
    if(!action) throw new Error('Fixture needs an action');
    action.text=action.text.replace(/Loblaws/g,'Invented Market');
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('rejects an unsupplied nearby place',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    const section=report.sections.find(s=>s.category==='groceries');
    if(!section) throw new Error('Fixture needs groceries');
    section.paragraphs.push('Invented Fuel is nearby; check current price.');
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('rejects altered confidence labels and preserves estimate ranges',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    const action=report.actions.find(a=>a.text.includes('estimate range'));
    if(!action) throw new Error('Fixture needs an estimated action');
    action.text=action.text.replace('estimate range','exact');
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('requires the top five in the supplied savings-versus-effort order',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    expect(report.actions.map(a=>a.id)).toEqual(input.suggestions.slice(0,5).map(s=>s.id));
    report.actions.reverse();
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('requires one section for every category and rejects extra output fields',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    expect(validateNarrative({...report,unsupplied:'claim'},input)).toBeNull();
    report.sections.pop();
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('keeps CAD reports separate from USD transactions',()=>{
    const input=narrativeInput(buildQuarterlyReport([...rows,{...rows[0],id:'usd',date:'2026-03-01',merchant:'US Cafe',description:'US Cafe',currency:'USD',amount:-9999,category:'dining',excluded:false,sample:false}],goal),null,[]);
    expect(input.merchantTotals.some(m=>m.merchant==='US Cafe')).toBe(false);
    expect(input.categoryTotals.find(c=>c.category==='groceries')?.totalCents).toBe(60000);
  });
  it('marks sample reports only when every included source row is sample',()=>{
    const input=fixtureInput();
    expect(reportIsSample(rows,input)).toBe(false);
    expect(reportIsSample(rows.map(t=>({...t,sample:true})),input)).toBe(true);
    expect(reportIsSample([],input)).toBe(false);
  });
  it('accepts original friendly prose instead of requiring template sentences',()=>{
    const input=fixtureInput(), report=templateNarrative(input);
    report.summary=['You have a practical starting point: review your $600.00 grocery spending, then choose a change that fits your routine.'];
    expect(validateNarrative(report,input)).toEqual(report);
    const request=narrativeRequest(input);
    expect(request.text.format.schema.properties['summary']).toEqual({type:'array',minItems:1,maxItems:5,items:{type:'string',minLength:1,maxLength:1200}});
  });
  it.each(['$1,420.80','CAD 1420.80','142080 cents','one thousand four hundred twenty dollars and eighty cents'])('accepts exact supplied money with formatting differences: %s',amount=>{
    const input=fixtureInput(),report=templateNarrative(input);
    input.categoryTotals[0] = {category:'groceries',totalCents:142080,monthlyAverageCents:142080};
    report.summary=[`Your grocery spending was ${amount}.`];
    expect(validateNarrative(report,input)).toEqual(report);
  });
  it.each(['$1,420.81','$1,420.805','$1.42k','USD $600.00','nineteen dollars','Save 10%','Save five percent','Save 0 per cent'])('rejects an unapproved or ambiguous figure: %s',claim=>{
    const input=fixtureInput(),report=templateNarrative(input);
    report.summary=[`Your spending: ${claim}.`];
    expect(validateNarrative(report,input)).toBeNull();
  });
  it.each(['Try Imaginary Store for groceries.','Shop at imaginary market next month.','Shop at invented fuel.','Invented Fuel is nearby; check current price.','Visit Ottawa next month.','Try No Frills Plus for groceries.','Shop at Target.'])('rejects unsupplied merchant/place references: %s',claim=>{
    const input=fixtureInput(),report=templateNarrative(input);
    report.summary=[claim];
    expect(validateNarrative(report,input)).toBeNull();
  });
  it('allows approved names with capitalisation differences and no invented percentages',()=>{
    const input=fixtureInput(),report=templateNarrative(input);
    report.summary=['In Toronto, try NO FRILLS for groceries and check current prices.'];
    expect(validateNarrative(report,input)).toEqual(report);
    expect(reportMoney(142080)).toBe('$1,420.80');
    expect(storeName('loblaws')).toBe('Loblaws');
  });
  it('accepts practical original action prose without mistaking ordinary nouns for places',()=>{
    const input=fixtureInput(),report=templateNarrative(input),action=report.actions[0];
    if(!action) throw new Error('Fixture needs an action');
    action.text='At Private merchant, try a shopping list built around meals you already make, and check what you have before you shop. Potential savings: $100.00 monthly or $1,200.00 yearly; confidence: exact. Effort: Moderate—a brief pantry check before each trip.';
    expect(validateNarrative(report,input)).toEqual(report);
  });
  it('normalises accepted financial formatting and store case without repeating currency',()=>{
    expect(formatNarrativeText('At no frills: CAD 1420.8, $1420.80 USD and 142080 cents.',fixtureInput())).toBe('At No Frills: $1,420.80, $1,420.80 and $1,420.80.');
  });
});
import { factCheckNarrative, splitSentences } from './narrative';
describe('Per-sentence fact-checking',()=>{
  it('replaces only the failing sentence with the built-in sentence for that spot',()=>{
    const input=fixtureInput(), built=templateNarrative(input), report=templateNarrative(input);
    report.summary=['You spent $600.00 on groceries this quarter. Save $9,999.99 at Imaginary Market.'];
    const checked=factCheckNarrative(report,input);
    if(!checked.ok) throw new Error(checked.reason);
    expect(checked.replaced).toBe(1);
    expect(checked.report.summary[0]).toBe(`You spent $600.00 on groceries this quarter. ${splitSentences(built.summary[0] ?? '')[1] ?? splitSentences(built.summary[0] ?? '')[0]}`);
    expect(checked.passRate).toBeGreaterThanOrEqual(0.7);
  });
  it('uses the built-in text for one action that loses its confidence label',()=>{
    const input=fixtureInput(), built=templateNarrative(input), report=templateNarrative(input);
    const action=report.actions[0]; if(!action) throw new Error('needs action');
    action.text='Try a shopping list at Private merchant.';
    const checked=factCheckNarrative(report,input);
    if(!checked.ok) throw new Error(checked.reason);
    expect(checked.report.actions[0]?.text).toBe(built.actions[0]?.text);
    expect(checked.report.actions.slice(1)).toEqual(built.actions.slice(1));
  });
  it('falls back below 70% passing sentences and names the first failure',()=>{
    const input=fixtureInput(), report=templateNarrative(input);
    const bad='Shop at Target.';
    report.summary=[bad,bad,bad,bad,bad];
    report.sections=report.sections.map(s=>({...s,paragraphs:[bad,bad,bad,bad,bad,bad,bad,bad]}));
    expect(factCheckNarrative(report,input)).toEqual({ok:false,reason:'ungrounded: "Shop at Target." (unapproved merchant or place)'});
  });
  it('reports missing_confidence_label when every action loses its label first',()=>{
    const input=fixtureInput(), report=templateNarrative(input);
    report.summary=['Start small.'];
    report.actions=report.actions.map(a=>({...a,text:'Plan ahead. Keep receipts. Review weekly. Shop with a list.'}));
    report.sections=report.sections.map(s=>({...s,paragraphs:['Review this next month.']}));
    const checked=factCheckNarrative(report,input);
    expect(checked).toEqual({ok:false,reason:'missing_confidence_label'});
  });
  it('capitalises DoorDash and CVS Pharmacy properly',()=>{
    expect(storeName('doordash')).toBe('DoorDash');
    expect(storeName('cvs pharmacy')).toBe('CVS Pharmacy');
  });
});
import { proseRule } from './narrative-grounding';
describe('Natural reader wording',()=>{
  it.each(['Based on the supplied totals, cut back.','This flag shows extra spending.','Your input shows a pattern.','From the data provided, try less.','The map results list a store.'])('rejects robotic wording: %s',sentence=>{
    expect(proseRule(sentence,fixtureInput())).toBe('unnatural wording');
  });
  it('swaps a robotic sentence for the built-in one in the same spot',()=>{
    const input=fixtureInput(), built=templateNarrative(input), report=templateNarrative(input);
    report.summary=['You spent $600.00 on groceries this quarter. The supplied numbers look high.'];
    const checked=factCheckNarrative(report,input);
    if(!checked.ok) throw new Error(checked.reason);
    expect(checked.replaced).toBe(1);
    expect(checked.report.summary[0]).not.toMatch(/supplied/);
    expect(checked.report.summary[0]).toBe(`You spent $600.00 on groceries this quarter. ${splitSentences(built.summary[0] ?? '')[1] ?? splitSentences(built.summary[0] ?? '')[0]}`);
  });
  it('tells the model to speak naturally',()=>{
    expect(narrativeRequest(fixtureInput()).instructions).toMatch(/never say "supplied", "flag", "input", "data provided" or "map results"/);
  });
});

describe('Private merchant naming', () => {
  it('keeps a store with a store number on the raw line by name', async () => {
    const { buildQuarterlyReport } = await import('./quarterly');
    const { narrativeInput } = await import('./narrative');
    const report = buildQuarterlyReport([{ id: 't', date: '2026-09-03', merchant: 'tim hortons', description: 'TIM HORTONS #10234', amount: -500, currency: 'CAD', category: 'dining', sample: false, excluded: false }], { name: 'G', amount: 100000, date: '2027-06-01', income: null, startingSavings: 0, currency: 'CAD' });
    expect(narrativeInput(report, null, []).merchantTotals[0]?.merchant).toBe('Tim Hortons');
  });
});

import { parseCSV } from './engine';
import { aiStoreLimit } from './narrative';
describe('What the AI summary leaves out',()=>{
  const statement=(lines:string[])=>parseCSV('Date,Description,Amount\n'+['2026-01','2026-02','2026-03'].flatMap(m=>lines.map((l,i)=>`${m}-${String(i%27+1).padStart(2,'0')},${l}`)).join('\n'),undefined,false,'CAD').transactions;
  it('never names the people you send money to',()=>{
    const sent=JSON.stringify(narrativeInput(buildQuarterlyReport(statement(['E-TRANSFER SENT JOHN SMITH,-500.00','INTERAC E-TRF JANE DOE,-80.00','ZELLE TO ROBERT JONES,-40.00','LOBLAWS,-120.00']),goal),null,[]));
    expect(sent).not.toMatch(/john|smith|jane|doe|robert|jones/i);
    expect(sent).toContain('e-Transfers and personal payments');
  });
  it('hides clinics, pharmacies and places of worship behind "Private merchant"',()=>{
    const sent=JSON.stringify(narrativeInput(buildQuarterlyReport(statement(['DR SMITH DENTAL CLINIC,-200.00','SHOPPERS DRUG MART,-30.00','ST MARYS CHURCH DONATION,-50.00','LOBLAWS,-120.00']),goal),null,[]));
    expect(sent).not.toMatch(/dental|clinic|shoppers|drug mart|church/i);
    expect(sent).toContain('Private merchant');
    expect(sent).toContain('Loblaws');
  });
  it(`sends at most the ${aiStoreLimit} biggest stores plus any a suggestion or pattern names`,()=>{
    const stores=Array.from({length:30},(_,i)=>`STORE ${String.fromCharCode(65+Math.floor(i/26))}${String.fromCharCode(65+i%26)} SHOP,-${(i+1)*3}.00`);
    const report=buildQuarterlyReport(statement(stores),goal);
    const input=narrativeInput(report,null,[]);
    expect(report.merchantGroups.length).toBe(30);
    const named=new Set([...input.suggestions.map(s=>s.merchant),...input.spendingFlags.flatMap(f=>f.merchant?[f.merchant]:[])]);
    expect(input.merchantTotals.length).toBeLessThanOrEqual(aiStoreLimit+named.size);
    expect(input.merchantTotals.length).toBeLessThan(30);
    for(const name of named) expect(input.merchantTotals.some(m=>m.merchant===name)).toBe(true);
  });
});

describe('Size limits on what one report request can carry',()=>{
  const many=<T,>(n:number,item:(i:number)=>T)=>Array.from({length:n},(_,i)=>item(i));
  it('rejects oversized lists and ids at the server boundary',()=>{
    const input=fixtureInput(), place=input.nearbyPlaces[0]!, suggestion=input.suggestions[0]!, flag={type:'price-increase' as const,merchant:'Loblaws',category:'groceries' as const,monthlyCents:100,yearlyCents:1200};
    expect(narrativeLimits).toEqual({merchants:400,suggestions:200,flags:200,places:25});
    expect(narrativeInputSchema.safeParse({...input,nearbyPlaces:many(25,()=>place)}).success).toBe(true);
    expect(narrativeInputSchema.safeParse({...input,nearbyPlaces:many(26,()=>place)}).success).toBe(false);
    expect(narrativeInputSchema.safeParse({...input,suggestions:many(200,i=>({...suggestion,id:`action-${i+1}`,rank:i+1}))}).success).toBe(true);
    expect(narrativeInputSchema.safeParse({...input,suggestions:many(201,i=>({...suggestion,id:`action-${i+1}`,rank:i+1}))}).success).toBe(false);
    expect(narrativeInputSchema.safeParse({...input,spendingFlags:many(201,()=>flag)}).success).toBe(false);
    expect(narrativeInputSchema.safeParse({...input,merchantTotals:many(401,()=>input.merchantTotals[0]!)}).success).toBe(false);
    expect(narrativeInputSchema.safeParse({...input,suggestions:[{...suggestion,id:`action-${'9'.repeat(40)}`}]}).success).toBe(false);
  });
  it('sends a very large quarter trimmed to the best-ranked suggestions instead of failing',()=>{
    // 260 cafés, each visited three times in every month: one "one fewer trip" suggestion each.
    const name=(i:number)=>`cafe ${String.fromCharCode(97+Math.floor(i/26)%26)}${String.fromCharCode(97+i%26)}`;
    const visits:Transaction[]=many(260,i=>i).flatMap(i=>['2026-01','2026-02','2026-03'].flatMap(month=>['01','12','24'].map(day=>({id:`${i}-${month}-${day}`,date:`${month}-${day}`,merchant:name(i),description:name(i).toUpperCase(),amount:-(1000+i*10),currency:'CAD' as const,category:'dining' as const,excluded:false,sample:false}))));
    const report=buildQuarterlyReport(visits,goal);
    expect(report.suggestions.length).toBeGreaterThan(narrativeLimits.suggestions);
    const sent=narrativeInput(report,null,many(30,i=>({id:`node/${i}`,name:`Cafe ${i}`,kind:'coffee' as const,lat:43,lon:-79,address:'',distanceKm:1,url:'https://www.openstreetmap.org/node/1',usuallyCheaper:false})));
    expect(sent.suggestions).toHaveLength(narrativeLimits.suggestions);
    expect(sent.suggestions.map(s=>s.merchant).slice(0,5)).toEqual(report.suggestions.slice(0,5).map(s=>storeName(s.merchant)));
    expect(sent.nearbyPlaces).toHaveLength(narrativeLimits.places);
    expect(sent.merchantTotals.length).toBeLessThanOrEqual(narrativeLimits.merchants);
  });
});

import { narrativeVocabulary } from './narrative';
describe('Built-in plan wording for plan switches', () => {
  it('names each cheaper plan, so two suggestions for the same company never read the same', () => {
    const csv = 'Date,Description,Amount\n2026-08-03,PRE-AUTHORIZED DEBIT ROGERS,-95.00\n2026-09-03,Bill payment - ROGERS,-95.00\n2026-09-15,PAYROLL DEPOSIT,2100.00\n';
    const report = buildQuarterlyReport(parseCSV(csv, undefined, false, 'CAD').transactions, { name: 'CAD buffer', amount: 100000, date: '2027-01-01', income: null, startingSavings: 0, currency: 'CAD' });
    const input = narrativeInput(report, null, []);
    const plans = input.suggestions.filter(s => s.strategy === 'switch-plan');
    expect(plans.length).toBeGreaterThan(1);
    const texts = plans.map(s => narrativeVocabulary(input).actionText.get(s.id)![0]!);
    expect(new Set(texts).size).toBe(texts.length);
    plans.forEach((s, i) => expect(texts[i]).toContain(s.alternative!));
    expect(validateNarrative(templateNarrative(input), input)).toEqual(templateNarrative(input));
  });
});
