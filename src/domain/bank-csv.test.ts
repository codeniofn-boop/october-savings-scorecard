import { describe, expect, it } from 'vitest';
import { parseAmount, parseCSV } from './engine';

// Made-up rows in the column layouts Canadian banks and cards use for their CSV downloads.
const read = (text: string) => parseCSV(text, undefined, false, 'CAD');

describe('Canadian bank CSV layouts', () => {
  it('Tangerine: uses Name as the store, not the Memo', () => {
    const r = read('Transaction date,Transaction,Name,Memo,Amount\n9/3/2026,DEBIT,TIM HORTONS #2241,,-4.85\n9/15/2026,CREDIT,EMPLOYER PAYROLL,Deposit,2100.00\n');
    expect(r.mapping.description).toBe('Name');
    expect(r.transactions.map(t => t.amount)).toEqual([-485, 210000]);
    expect(r.rejected).toBe(0);
  });
  it('Simplii: reads Funds Out and Funds In', () => {
    const r = read('Date, Transaction Details, Funds Out, Funds In\n09/03/2026,TIM HORTONS #2241,4.85,\n09/15/2026,PAYROLL DEPOSIT,,2100.00\n');
    expect([r.mapping.debit, r.mapping.credit]).toEqual(['Funds Out', 'Funds In']);
    expect(r.transactions.map(t => t.amount)).toEqual([-485, 210000]);
  });
  it('RBC: reads the CAD$ column and Description 1, never the account number', () => {
    const r = read('"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"\nChequing,01234-5678901,9/3/2026,,"TIM HORTONS #2241",,-4.85,\nChequing,01234-5678901,9/15/2026,,"PAYROLL DEPOSIT",,2100.00,\n');
    expect(r.mapping.amount).toBe('CAD$');
    expect(r.mapping.description).toBe('Description 1');
    expect(r.transactions.map(t => t.amount)).toEqual([-485, 210000]);
    expect(r.transactions.every(t => !t.description.includes('5678901'))).toBe(true);
  });
  it('BMO: skips the "valid as of" lines above the column names', () => {
    const r = read("Following data is valid as of 20261001100000 (Year/Month/Day/Hour/Minute/Second)\n\n\nFirst Bank Card,Transaction Type,Date Posted, Transaction Amount,Description\n'500766**********',DEBIT,20260903,-4.85,[DN]TIM HORTONS #2241\n'500766**********',CREDIT,20260915,2100.00,[DD]PAYROLL DEPOSIT\n");
    expect(r.mapping.date).toBe('Date Posted');
    expect(r.mapping.amount).toBe('Transaction Amount');
    expect(r.transactions.map(t => [t.date, t.amount])).toEqual([['2026-09-03', -485], ['2026-09-15', 210000]]);
    expect(r.transactions[0]!.merchant).toMatch(/^tim hortons/i);
  });
  it('Rogers Bank card: uses Merchant Name, not Merchant Category, and reads positive purchases as spending', () => {
    const header = 'Date,Posted Date,Reference Number,Activity Type,Status,Card Number,Merchant Category,Merchant Name,Merchant City,Merchant State/Province,Merchant Country,Merchant Postal Code/Zip,Amount,Rewards,Name on Card';
    const row = (d: string, name: string, amount: string) => `${d},${d},123,TRANS,APPROVED,************1234,Restaurants,${name},TORONTO,ON,CAN,M5V,${amount},,PAT SAMPLE`;
    const r = read([header, row('2026-09-03', 'TIM HORTONS #2241', '$4.85'), row('2026-09-05', 'LOBLAWS #1234', '$62.10'), row('2026-09-09', 'SHELL C04211', '$48.00')].join('\n'));
    expect(r.mapping.description).toBe('Merchant Name');
    expect(r.mapping.date).toBe('Date');
    expect(r.transactions.map(t => t.amount)).toEqual([-485, -6210, -4800]);
  });
  it('EQ Bank: reads a "Transfer date" column', () => {
    const r = read('Transfer date,Description,Amount,Balance\n03 Sep 2026,TIM HORTONS #2241,-$4.85,$995.15\n15 Sep 2026,PAYROLL DEPOSIT,$2100.00,$3095.15\n');
    expect(r.mapping.date).toBe('Transfer date');
    expect(r.transactions.map(t => [t.date, t.amount])).toEqual([['2026-09-03', -485], ['2026-09-15', 210000]]);
  });
  it('French exports: Date, Débit and Crédit columns with decimal commas', () => {
    const r = read('Date;Description;Catégorie;Débit;Crédit;Solde\n2026-09-03;TIM HORTONS #2241;Restaurants;4,85;;995,15\n2026-09-15;DEPOT PAIE;Revenu;;2 100,00;3 095,15\n');
    expect([r.mapping.debit, r.mapping.credit]).toEqual(['Débit', 'Crédit']);
    expect(r.transactions.map(t => t.amount)).toEqual([-485, 210000]);
  });
  it('French exports: a single Montant column', () => {
    const r = read('Date de transaction;Description;Montant\n2026-09-03;TIM HORTONS #2241;-4,85\n2026-09-15;DEPOT PAIE;2100,00\n');
    expect(r.mapping.amount).toBe('Montant');
    expect(r.mapping.date).toBe('Date de transaction');
    expect(r.transactions.map(t => t.amount)).toEqual([-485, 210000]);
  });
});

describe('Decimal commas', () => {
  it('reads French-style amounts without breaking English thousands', () => {
    expect(parseAmount('4,85')).toBe(485);
    expect(parseAmount('-2 100,00')).toBe(-210000);
    expect(parseAmount('1 234,56 $')).toBe(123456);
    expect(parseAmount('1,234')).toBe(123400);
    expect(parseAmount('1,234.56')).toBe(123456);
  });
});
