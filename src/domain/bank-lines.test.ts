import { describe, expect, it } from 'vitest';
import { categorize, excluded, normalizeMerchant } from './engine';
import { displayMerchantName } from './merchant';

const shown = (description: string) => displayMerchantName(normalizeMerchant(description));

// Made-up lines in the wording Canadian chequing accounts use for bills and automatic payments.
describe('Bill payments and automatic debits', () => {
  it('keeps only the company name', () => {
    expect(shown('PRE-AUTHORIZED DEBIT ROGERS')).toBe('Rogers');
    expect(shown('Preauthorized Payment ENBRIDGE GAS')).toBe('Enbridge Gas');
    expect(shown('Bill payment - ROGERS')).toBe('Rogers');
    expect(shown('BILL PMT TORONTO HYDRO')).toBe('Toronto Hydro');
    expect(shown('MISC PAYMENT ENBRIDGE GAS')).toBe('Enbridge Gas');
    expect(shown('AUTOMATIC PAYMENT BELL CANADA')).toBe('Bell Canada');
  });
  it('groups the same company however the bank words the line', () => {
    expect(new Set(['PRE-AUTHORIZED DEBIT ROGERS', 'Bill payment - ROGERS', 'ROGERS'].map(normalizeMerchant)).size).toBe(1);
  });
  it('still files them as bills', () => {
    expect(categorize('PRE-AUTHORIZED DEBIT ROGERS')).toBe(categorize('ROGERS'));
    expect(categorize('BILL PMT TORONTO HYDRO')).toBe(categorize('TORONTO HYDRO'));
  });
  it('still leaves out card payments made by bill payment', () => {
    expect(excluded('Bill payment - RBC VISA')).toBe(true);
    expect(excluded('BILL PMT MASTERCARD BMO')).toBe(true);
  });
  it('drops BMO transaction codes like [CW] and [DN]', () => {
    expect(shown('[CW]ATM WITHDRAWAL')).toBe('Atm Withdrawal');
    expect(shown('[DN]TIM HORTONS #2241')).toBe('Tim Hortons');
  });
  it('does not strip words that belong to a store name', () => {
    expect(shown('PAD THAI KITCHEN TORONTO ON')).toBe('Pad Thai Kitchen');
    expect(shown('BILLY BISHOP AIRPORT')).toBe('Billy Bishop Airport');
  });
  it('names a cut-off Shoppers Drug Mart in full', () => {
    expect(shown('IDP PURCHASE - 1234 SHOPPERS DRUG M')).toBe('Shoppers Drug Mart');
    expect(shown('SHOPPERS DRUG MART #1234')).toBe('Shoppers Drug Mart');
  });
});
