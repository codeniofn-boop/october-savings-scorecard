import { describe, expect, it } from 'vitest';
import { isOFX, parseOFX } from './ofx';

// Made-up downloads in the two OFX styles banks use: older SGML (no closing tags) and newer XML.
const sgml = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261001120000<LANGUAGE>ENG</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STMTRS><CURDEF>CAD<BANKACCTFROM><BANKID>000312345<ACCTID>5678901234<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260901<DTEND>20260930
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260903120000[-5:EST]<TRNAMT>-4.85<FITID>90000001<NAME>TIM HORTONS #2241<MEMO>Point of sale</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260905<TRNAMT>-62.10<FITID>90000002<NAME>LOBLAWS #1234</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260915<TRNAMT>2100.00<FITID>90000003<NAME>PAYROLL DEPOSIT</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260920<TRNAMT>-12.00<FITID>90000004<NAME><MEMO>A&amp;W #1001</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1234.56<DTASOF>20260930</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const xml = `<?xml version="1.0" encoding="UTF-8"?><?OFX OFXHEADER="200" VERSION="211"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>USD</CURDEF><CCACCTFROM><ACCTID>4500123412341234</ACCTID></CCACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260904</DTPOSTED><DTUSER>20260903</DTUSER><TRNAMT>-4.85</TRNAMT><FITID>A1</FITID><NAME>TIM HORTONS #2241</NAME></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260920</DTPOSTED><TRNAMT>50.00</TRNAMT><FITID>A2</FITID><NAME>PAYMENT - THANK YOU</NAME></STMTTRN></BANKTRANLIST>
</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;

describe('OFX / QFX bank downloads', () => {
  it('recognises OFX files by their content', () => {
    expect(isOFX(sgml)).toBe(true);
    expect(isOFX(xml)).toBe(true);
    expect(isOFX('Date,Description,Amount\n2026-09-03,TIM HORTONS,-4.85')).toBe(false);
  });
  it('reads an older SGML bank download: dates, signed amounts and store names', () => {
    const r = parseOFX(sgml, 'USD');
    expect(r.currency).toBe('CAD');
    expect(r.transactions.map(t => [t.date, t.amount])).toEqual([['2026-09-03', -485], ['2026-09-05', -6210], ['2026-09-15', 210000], ['2026-09-20', -1200]]);
    expect(r.transactions[0]!.merchant).toMatch(/^tim hortons/i);
    expect(r.transactions[3]!.description).toBe('A&W #1001');
    expect(r.needsMapping).toBe(false);
    expect(r.rejected).toBe(0);
  });
  it('never uses the account or card number', () => {
    const r = parseOFX(sgml, 'CAD');
    expect(JSON.stringify(r.transactions)).not.toContain('5678901234');
    expect(JSON.stringify(parseOFX(xml, 'CAD').transactions)).not.toContain('4500123412341234');
  });
  it('reads a newer XML card download, using the purchase date when given', () => {
    const r = parseOFX(xml, 'CAD');
    expect(r.currency).toBe('USD');
    expect(r.transactions.map(t => [t.date, t.amount])).toEqual([['2026-09-03', -485], ['2026-09-20', 5000]]);
  });
  it('gives the same ids as the same purchase read from a CSV, so overlapping files are not double counted', async () => {
    const { parseCSV } = await import('./engine');
    const fromCsv = parseCSV('Date,Description,Amount\n2026-09-03,TIM HORTONS #2241,-4.85\n', undefined, false, 'CAD').transactions[0]!;
    expect(parseOFX(sgml, 'CAD').transactions[0]!.id).toBe(fromCsv.id);
  });
  it('returns nothing for an OFX file without transactions', () => {
    expect(parseOFX('OFXHEADER:100\n<OFX><BANKMSGSRSV1></BANKMSGSRSV1></OFX>', 'CAD').transactions).toEqual([]);
  });
});
