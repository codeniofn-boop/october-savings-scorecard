import { describe, expect, it } from 'vitest';
import { buildQuarterlyReport } from './quarterly';
import { narrativeInput, narrativeInputSchema, templateNarrative, validateNarrative, narrativeRequest, reportIsSample, type NarrativeInput } from './narrative';
import type { Transaction } from './engine';
const goal = { name:'Goal',amount:100000,date:'2027-01-01',income:null,startingSavings:0,currency:'CAD' as const };
const rows:Transaction[] = ['2026-01','2026-02','2026-03'].flatMap((month,i)=>[1,2].map(day=>({id:`${i}-${day}`,date:`${month}-0${day}`,merchant:'loblaws',description:'LOBLAWS RAW DESCRIPTION SENTINEL 1234567890123456 user@example.com M5V 2T6',amount:-10000,currency:'CAD',category:'groceries',excluded:false,sample:false})));
export const fixtureInput = ():NarrativeInput => narrativeInput(buildQuarterlyReport(rows,goal),'Toronto',[{id:'way/1',name:'No Frills',kind:'groceries',lat:43,lon:-79,address:'M5V 2T6',distanceKm:1,url:'https://www.openstreetmap.org/way/1',usuallyCheaper:true}]);
describe('Private grounded quarterly narratives',()=>{
  it('sends exact category aggregates and ranked savings rather than raw rows',()=>{
    const input=fixtureInput();
    expect(input.categoryTotals.find(c=>c.category==='groceries')).toMatchObject({totalCents:60000,monthlyAverageCents:20000});
    expect(input.merchantTotals[0]?.merchant).toBe('Private merchant');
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
    action.text=action.text.replace('Private merchant','Invented Market');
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
});
