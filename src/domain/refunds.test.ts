import { describe, expect, it } from 'vitest';
import { buildReport, parseCSV, savedCategory, type Goal } from './engine';
import { compareMonth } from './monthly';

const csv = [
  'Date,Description,Amount',
  '2026-09-01,ACME PAYROLL,2000.00',
  '2026-09-03,AMAZON.CA ORDER 123,-80.00',
  '2026-09-10,AMAZON.CA REFUND 123,80.00',
  '2026-09-12,WINNERS RETURN,25.00',
  '2026-09-15,CRA TAX REFUND,500.00',
  '2026-09-20,LOBLAWS 1029,-60.00',
  '2026-09-25,PURCHASE REVERSAL UBER,12.00',
].join('\n');
const goal: Goal = { name: 'Fund', amount: 100000, date: '2027-09-01', income: null, startingSavings: 0, currency: 'CAD' };

describe('Refunds are not income (PP-007)', () => {
  const rows = parseCSV(csv, undefined, false, 'CAD').transactions;
  const byDesc = (d: string) => rows.find(t => t.description.includes(d))!;
  it('files a store refund under the store, and real deposits and tax refunds as income', () => {
    expect(byDesc('AMAZON.CA REFUND').category).toBe('shopping');
    expect(byDesc('WINNERS RETURN').category).not.toBe('income');
    expect(byDesc('PURCHASE REVERSAL').category).not.toBe('income');
    expect(byDesc('ACME PAYROLL').category).toBe('income');
    expect(byDesc('CRA TAX REFUND').category).toBe('income');
  });
  it('leaves refunds out of monthly income', () => {
    expect(compareMonth(rows, 'CAD', '2026-09').income).toBe(250000);
    expect(buildReport(rows, goal).income).toBe(250000);
  });
  it('moves a refund saved earlier as income to its store category on load', () => {
    expect(savedCategory('AMAZON.CA REFUND 123', 8000, 'income')).toBe('shopping');
    expect(savedCategory('ACME PAYROLL', 200000, 'income')).toBe('income');
  });
});

describe('Store names written as web addresses', () => {
  it('keeps the name before .com / .ca instead of dropping it', async () => {
    const { normalizeMerchant, categorize } = await import('./engine');
    expect(normalizeMerchant('AMAZON.CA ORDER 123')).toContain('amazon');
    expect(normalizeMerchant('NETFLIX.COM 866-579-7172 ON')).toContain('netflix');
    expect(normalizeMerchant('WWW.COSTCO.CA')).toContain('costco');
    expect(categorize('AMAZON.CA ORDER 123')).toBe('shopping');
    expect(categorize('NETFLIX.COM 866-579-7172 ON')).toBe('subscriptions');
  });
});

describe('Card numbers are masked without eating the next word (PP-020)', () => {
  it('keeps the space after the masked number', async () => {
    const { maskSensitive } = await import('./mask');
    expect(maskSensitive('VISA 4512 3456 7890 1234 PURCHASE')).toBe('VISA [masked] PURCHASE');
    expect(maskSensitive('ACCT 123456789012 FEE')).toBe('ACCT [masked] FEE');
  });
});

describe('Bank fee wording on Canadian statements', () => {
  it('files account, plan and service fees as Fees & interest', async () => {
    const { categorize } = await import('./engine');
    for (const d of ['MONTHLY ACCOUNT FEE', 'MONTHLY PLAN FEE', 'SERVICE CHARGE', 'OVERDRAFT INTEREST', 'NSF FEE', 'MONTHLY BANK FEE']) expect([d, categorize(d)]).toEqual([d, 'fees']);
    expect(categorize('E-TRANSFER SENT FEE SPLIT ALEX')).not.toBe('fees');
  });
});
