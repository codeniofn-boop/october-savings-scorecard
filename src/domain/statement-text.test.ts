import { describe, expect, it } from 'vitest';
import { readStatementText, type TextCell } from './statement-text';
import { excluded } from './engine';

// Builds a page the way the PDF reader sees it: text pieces with x (left edge) and y (higher = nearer the top).
let y = 800;
const line = (...cells: [number, string][]): TextCell[] => { y -= 14; return cells.map(([x, text]) => ({ text, x, y, w: text.length * 5 })); };
const page = (...lines: TextCell[][]) => { const cells = lines.flat(); y = 800; return cells; };
const rows = (cells: TextCell[]) => readStatementText([cells]).rows.map(r => [r.date, r.description, r.amount]);

describe('RBC chequing', () => {
  const pdf = page(
    line([40, 'Royal Bank of Canada'], [300, 'Your account statement']),
    line([40, 'From August 6, 2026 to September 5, 2026']),
    line([40, 'Date'], [100, 'Description'], [330, 'Withdrawals ($)'], [420, 'Deposits ($)'], [510, 'Balance ($)']),
    line([40, '06 Aug'], [100, 'Opening Balance'], [520, '1,000.00']),
    line([40, '08 Aug'], [100, 'Payroll Deposit ACME INC'], [430, '2,000.00'], [520, '3,000.00']),
    line([100, 'e-Transfer sent'], [340, '50.00'], [520, '2,950.00']),
    line([100, 'JOHN SMITH 5GH7']),
    line([40, '15 Aug'], [100, 'Interac purchase - 1234 LOBLAWS 1029'], [340, '82.10'], [520, '2,867.90']),
    line([40, '05 Sep'], [100, 'Monthly fee'], [340, '4.00'], [520, '2,863.90']),
    line([100, 'Closing Balance'], [520, '2,863.90']),
    line([40, 'Page 1 of 1']),
  );
  it('reads day-month dates with the year from the statement period, the same date for later rows that day, and the right column', () => {
    expect(rows(pdf)).toEqual([
      ['2026-08-08', 'Payroll Deposit ACME INC', 200000],
      ['2026-08-08', 'e-Transfer sent JOHN SMITH 5GH7', -5000],
      ['2026-08-15', 'Interac purchase - 1234 LOBLAWS 1029', -8210],
      ['2026-09-05', 'Monthly fee', -400],
    ]);
    expect(readStatementText([pdf]).kind).toBe('bank');
  });
});

describe('RBC Visa', () => {
  it('uses the transaction date, crosses into the new year, and treats a minus as a credit', () => {
    const pdf = page(
      line([40, 'RBC ROYAL BANK VISA'], [300, 'STATEMENT FROM DEC 06, 2026 TO JAN 05, 2027']),
      line([40, 'TRANSACTION DATE'], [110, 'POSTING DATE'], [180, 'ACTIVITY DESCRIPTION'], [480, 'AMOUNT ($)']),
      line([40, 'DEC 20'], [110, 'DEC 22'], [180, 'AMAZON.CA AMAZON.CA ON'], [480, '$45.99']),
      line([40, 'JAN 02'], [110, 'JAN 03'], [180, 'PAYMENT - THANK YOU / PAIEMENT - MERCI'], [480, '-$500.00']),
      line([40, 'JAN 03'], [110, 'JAN 04'], [180, 'TIM HORTONS #1234 TORONTO ON'], [480, '$6.45']),
      line([40, 'NEW BALANCE'], [480, '$1,234.56']),
    );
    expect(rows(pdf)).toEqual([
      ['2026-12-20', 'AMAZON.CA AMAZON.CA ON', -4599],
      ['2027-01-02', 'PAYMENT - THANK YOU / PAIEMENT - MERCI', 50000],
      ['2027-01-03', 'TIM HORTONS #1234 TORONTO ON', -645],
    ]);
    expect(readStatementText([pdf]).kind).toBe('card');
  });
});

describe('TD chequing', () => {
  it('reads the date printed after the amounts ("SEP05") and a two-digit year in the period', () => {
    const pdf = page(
      line([40, 'TD Canada Trust'], [300, 'Statement From - To'], [420, 'AUG 31/26 - SEP 30/26']),
      line([40, 'Description'], [300, 'Withdrawals'], [380, 'Deposits'], [450, 'Date'], [510, 'Balance']),
      line([40, 'BALANCE FORWARD'], [450, 'AUG31'], [510, '500.00']),
      line([40, 'TIM HORTONS #10'], [305, '6.45'], [450, 'SEP05'], [510, '493.55']),
      line([40, 'PAYROLL ACME'], [385, '1,500.00'], [450, 'SEP15'], [510, '1,993.55']),
      line([40, 'MONTHLY PLAN FEE'], [305, '16.95'], [450, 'SEP30'], [510, '1,976.60']),
    );
    expect(rows(pdf)).toEqual([
      ['2026-09-05', 'TIM HORTONS #10', -645],
      ['2026-09-15', 'PAYROLL ACME', 150000],
      ['2026-09-30', 'MONTHLY PLAN FEE', -1695],
    ]);
  });
});

describe('Scotiabank Visa', () => {
  it('drops the reference column and reads a trailing minus as a credit', () => {
    const pdf = page(
      line([40, 'Scotiabank Scene+ Visa card'], [300, 'Statement period Aug 6 - Sep 5, 2026']),
      line([40, 'Ref.#'], [80, 'Trans. date'], [140, 'Post date'], [200, 'Details'], [500, 'Amount($)']),
      line([40, '001'], [80, 'Aug 10'], [140, 'Aug 11'], [200, 'SHOPPERS DRUG MART #12 TORONTO ON'], [500, '23.00']),
      line([40, '002'], [80, 'Aug 20'], [140, 'Aug 21'], [200, 'PAYMENT FROM - *****01*2345'], [500, '300.00-']),
    );
    expect(rows(pdf)).toEqual([
      ['2026-08-10', 'SHOPPERS DRUG MART #12 TORONTO ON', -2300],
      ['2026-08-20', 'PAYMENT FROM - *****01*2345', 30000],
    ]);
  });
});

describe('BMO Mastercard', () => {
  it('reads "Sep. 3" dates, drops the reference number and reads CR as a credit', () => {
    const pdf = page(
      line([40, 'BMO Mastercard'], [300, 'Statement period Aug. 21, 2026 - Sep. 20, 2026']),
      line([40, 'TRANS DATE'], [100, 'POSTING DATE'], [170, 'DESCRIPTION'], [400, 'REFERENCE NO.'], [500, 'AMOUNT ($)']),
      line([40, 'Sep. 3'], [100, 'Sep. 5'], [170, 'UBER CANADA/UBERTRIP TORONTO ON'], [400, '5512345678901234'], [500, '18.20']),
      line([40, 'Sep. 9'], [100, 'Sep. 9'], [170, 'PAYMENT RECEIVED - THANK YOU'], [400, '5512345678901235'], [500, '250.00 CR']),
    );
    expect(rows(pdf)).toEqual([
      ['2026-09-03', 'UBER CANADA/UBERTRIP TORONTO ON', -1820],
      ['2026-09-09', 'PAYMENT RECEIVED - THANK YOU', 25000],
    ]);
  });
});

describe('CIBC', () => {
  it('chequing: keeps the date for later rows that day and reads deposits', () => {
    const pdf = page(
      line([40, 'CIBC Account Statement'], [300, 'For Sep 1 to Sep 30, 2026']),
      line([40, 'Date'], [100, 'Description'], [330, 'Withdrawals ($)'], [420, 'Deposits ($)'], [510, 'Balance ($)']),
      line([40, 'Sep 1'], [100, 'Opening balance'], [515, '$2,000.00']),
      line([40, 'Sep 2'], [100, 'INTERAC E-TRANSFER SENT'], [335, '1,450.00']),
      line([100, "POINT OF SALE PURCHASE MAC'S CONV"], [335, '7.10'], [515, '542.90']),
      line([40, 'Sep 25'], [100, 'E-TRANSFER RECEIVED'], [425, '40.00'], [515, '582.90']),
    );
    expect(rows(pdf)).toEqual([
      ['2026-09-02', 'INTERAC E-TRANSFER SENT', -145000],
      ['2026-09-02', "POINT OF SALE PURCHASE MAC'S CONV", -710],
      ['2026-09-25', 'E-TRANSFER RECEIVED', 4000],
    ]);
  });
  it('Visa: leaves the spend category out of the description', () => {
    const pdf = page(
      line([40, 'CIBC Dividend Visa'], [300, 'Statement period: Aug 16 to Sep 15, 2026']),
      line([40, 'Trans date'], [100, 'Post date'], [170, 'Description'], [380, 'Spend Categories'], [500, 'Amount($)']),
      line([40, 'Aug 18'], [100, 'Aug 19'], [170, 'DOORDASH*PIZZA PIZZA TORONTO ON'], [380, 'Restaurants'], [500, '32.40']),
    );
    expect(rows(pdf)).toEqual([['2026-08-18', 'DOORDASH*PIZZA PIZZA TORONTO ON', -3240]]);
  });
});

describe('Other statements', () => {
  it('still reads simple lines that start with a full date', () => {
    const pdf = page(line([40, '2026-09-05 COFFEE SHOP -4.50']), line([40, '2026-09-06 PAYROLL 1,200.00']));
    expect(rows(pdf)).toEqual([['2026-09-05', 'COFFEE SHOP', -450], ['2026-09-06', 'PAYROLL', 120000]]);
  });
  it('finds nothing in a page without transactions', () => {
    expect(rows(page(line([40, 'Thank you for banking with us.'])))).toEqual([]);
  });
  it('reads French month names', () => {
    const pdf = page(
      line([40, 'Relevé du 1 sept. 2026 au 30 sept. 2026']),
      line([40, 'Date'], [100, 'Description'], [330, 'Retraits ($)'], [420, 'Dépôts ($)'], [510, 'Solde ($)']),
      line([40, '12 sept.'], [100, 'METRO 123 MONTREAL QC'], [335, '54.20'], [515, '945.80']),
    );
    expect(rows(pdf)).toEqual([['2026-09-12', 'METRO 123 MONTREAL QC', -5420]]);
  });
});

describe('Card payments', () => {
  it('are left out of spending and income', () => {
    for (const d of ['PAYMENT - THANK YOU / PAIEMENT - MERCI', 'PAYMENT RECEIVED - THANK YOU', 'PAYMENT FROM - *****01*2345', 'PAYMENT THANK YOU']) expect(excluded(d)).toBe(true);
    expect(excluded('PAYMENT TO HYDRO ONE')).toBe(false);
  });
});
