import { describe, expect, it } from 'vitest';
import { commitmentIsSample, defaultCurrency, keepRealRecords, preferredCurrency, scorecardIsSample } from './sample-origin';
import type { Commitment, Transaction } from './engine';

const commitment: Commitment = { id: 'real', category: 'groceries', title: 'Groceries', description: '', baseline: 10000, target: 9000, savings: 1000, difficulty: 'Easy', metric: 'spend', startedMonth: '2026-10', currency: 'CAD', merchant: 'loblaws' };
const row: Transaction = { id: 'one', date: '2026-09-01', merchant: 'loblaws', description: 'Loblaws', amount: -10000, currency: 'CAD', category: 'groceries', excluded: false, sample: true };
describe('Sample cleanup rules', () => {
  it('keeps real and unknown-origin commitments when clearing samples', () => {
    expect(keepRealRecords([{ ...commitment, id: 'sample', sample: true }, { ...commitment, sample: false }, { ...commitment, id: 'legacy' }]).map(c => c.id)).toEqual(['real', 'legacy']);
  });
  it('keeps real and unknown-origin scorecards when clearing samples', () => {
    expect(keepRealRecords([{ month: '2026-10', sample: true }, { month: '2026-11', sample: false }, { month: '2026-12' }]).map(s => s.month)).toEqual(['2026-11', '2026-12']);
  });
  it('marks commitments as sample only when their actual baseline is entirely sample data', () => {
    expect(commitmentIsSample([row], commitment, 'CAD')).toBe(true);
    expect(commitmentIsSample([row, { ...row, id: 'real', sample: false }], commitment, 'CAD')).toBe(false);
    expect(commitmentIsSample([], commitment, 'CAD')).toBe(false);
  });
  it('never marks mixed or real-commitment scorecards as sample', () => {
    expect(scorecardIsSample([row], 'CAD', '2026-10', [{ ...commitment, sample: true }])).toBe(true);
    expect(scorecardIsSample([row], 'CAD', '2026-10', [{ ...commitment, sample: false }])).toBe(false);
    expect(scorecardIsSample([row, { ...row, sample: false }], 'CAD', '2026-10', [])).toBe(false);
  });
  it('defaults the currency to CAD', () => { expect(defaultCurrency).toBe('CAD'); });
});
describe('Opening currency',()=>{
  const row=(currency:'CAD'|'USD',date:string,sample:boolean):Transaction=>({ id:`${currency}${date}${sample}`, date, merchant:'m', description:'m', amount:-100, currency, category:'other', excluded:false, sample });
  it('opens sample-only data on the sample currency, not an empty one',()=>{
    expect(preferredCurrency([row('USD','2026-09-01',true)])).toBe('USD');
  });
  it('prefers real uploads over newer sample rows',()=>{
    expect(preferredCurrency([row('CAD','2026-08-01',false),row('USD','2026-10-01',true)])).toBe('CAD');
  });
  it('falls back to the default with no rows',()=>{
    expect(preferredCurrency([])).toBe(defaultCurrency);
  });
});
