import { describe, expect, it } from 'vitest';
import { parseCSV, buildReport, type Goal } from './engine';
import { compareMonth } from './monthly';
import { netPersonalTransfers } from './transfers';

const rows = (lines: string[]) => parseCSV(['Date,Description,Amount', ...lines].join('\n'), undefined, false, 'CAD').transactions;
const goal: Goal = { name: 'Fund', amount: 100000, date: '2027-09-01', income: null, startingSavings: 0, currency: 'CAD' };

describe('Received e-Transfers offset sent ones (same month)', () => {
  const data = rows([
    '2026-09-01,ACME PAYROLL,2000.00',
    '2026-09-03,E-TRANSFER SENT ALEX,-60.00',
    '2026-09-10,E-TRANSFER SENT SAM,-40.00',
    '2026-09-12,E-TRANSFER RECEIVED ALEX,30.00',
    '2026-09-20,LOBLAWS 1029,-50.00',
    '2026-10-02,E-TRANSFER RECEIVED SAM,500.00',
    '2026-10-04,E-TRANSFER SENT SAM,-100.00',
  ]);
  const netted = netPersonalTransfers(data);
  it('takes money received back off what was sent, and leaves it out of income', () => {
    const sep = compareMonth(netted, 'CAD', '2026-09');
    expect(sep.income).toBe(200000);
    expect(sep.spending).toBe(12000); // 100 sent - 30 back + 50 groceries
  });
  it('counts anything received beyond what was sent that month as income', () => {
    const oct = compareMonth(netted, 'CAD', '2026-10');
    expect(oct.income).toBe(40000);
    expect(oct.spending).toBe(0);
  });
  it('never changes the saved rows themselves, and never makes a payment positive', () => {
    expect(data.find(t => t.description.includes('SENT ALEX'))!.amount).toBe(-6000);
    expect(netted.every(t => !(t.merchant === 'personal transfers' && t.amount > 0 && t.category !== 'income'))).toBe(true);
    expect(netted.filter(t => t.description.includes('SENT')).every(t => t.amount <= 0)).toBe(true);
  });
  it('feeds the Spending report the same way', () => {
    const report = buildReport(netPersonalTransfers(rows(['2026-09-01,ACME PAYROLL,2000.00', '2026-09-03,E-TRANSFER SENT ALEX,-60.00', '2026-09-12,E-TRANSFER RECEIVED ALEX,60.00', '2026-09-25,LOBLAWS 1029,-10.00'])), goal);
    expect(report.income).toBe(200000);
  });
  it('leaves a month with no received e-Transfers exactly as it was', () => {
    const plain = rows(['2026-09-01,ACME PAYROLL,2000.00', '2026-09-03,E-TRANSFER SENT ALEX,-60.00']);
    expect(netPersonalTransfers(plain)).toEqual(plain);
  });
});
