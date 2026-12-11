import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Transaction } from '@/domain/engine';
import { deleteTransactionsFn, loadWorkspaceFn, saveTransactionsFn, type SavedWorkspace } from '@/lib/savings.functions';
import { recorded } from '@/test/server-fn-recorder';
import { AuthContext } from './auth-context';
import { WorkspaceProvider, useWorkspace } from './workspace';
import { UploadPage } from './pages';

const { toast } = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('sonner', () => ({ toast }));
// Server functions keep their real input checks; only what the "server" answers is stubbed per test.
vi.mock('@tanstack/react-start', async original => {
  const { withRecordedServerFns } = await import('@/test/server-fn-recorder');
  return withRecordedServerFns(await original<object>());
});
vi.mock('@tanstack/react-router', async original => ({
  ...await original<object>(),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

// jsdom 20 has no Blob.text(), which the upload screen uses to read a CSV; read it the way older browsers would.
if (!('text' in Blob.prototype)) Object.defineProperty(Blob.prototype, 'text', {
  value(this: Blob) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(this);
    });
  },
});

const emptyWorkspace: SavedWorkspace = { transactions: [], goals: [], commitments: [], rules: {}, scorecards: [], reviews: [], profile: null };
const save = vi.fn();
const remove = vi.fn();
const withUndo = expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) });
const savedBatches = () => save.mock.calls.map(([data]) => (data as { transactions: Transaction[] }).transactions);

function WorkspaceRows() {
  const w = useWorkspace();
  return <output aria-label="Workspace rows" data-ready={w.ready}>{w.transactions.length}</output>;
}

async function mount() {
  render(<AuthContext.Provider value={{ user: { id: 'user-a' } as User, ready: true, signOut: async () => {} }}>
    <WorkspaceProvider><UploadPage /><WorkspaceRows /></WorkspaceProvider>
  </AuthContext.Provider>);
  await waitFor(() => expect(screen.getByLabelText('Workspace rows')).toHaveAttribute('data-ready', 'true'));
}

function upload(name: string, content: string, size?: number) {
  const file = new File([content], name, { type: name.endsWith('.csv') ? 'text/csv' : 'application/octet-stream' });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  fireEvent.change(screen.getByLabelText('Choose statement files (CSV, OFX/QFX or PDF)'), { target: { files: [file] } });
}

const rows = () => screen.getByLabelText('Workspace rows').textContent;
const previewRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell').map(cell => cell.textContent));
const confirm = async () => fireEvent.click(await screen.findByRole('button', { name: /Confirm & add transactions/ }));

const signedCsv = [
  'Date,Description,Amount',
  '2026-09-02,LOBLAWS TORONTO,-82.15',
  '2026-09-05,PAYROLL DEPOSIT ACME,2500.00',
  '2026-09-09,STARBUCKS,-6.45',
].join('\n');

describe('Upload screen', () => {
  beforeEach(() => {
    toast.error.mockReset();
    toast.success.mockReset();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    recorded(loadWorkspaceFn).stub = async () => emptyWorkspace;
    recorded(saveTransactionsFn).stub = save;
    remove.mockReset();
    remove.mockResolvedValue({ removed: 0 });
    recorded(deleteTransactionsFn).stub = remove;
  });

  it('previews a signed CSV and adds its rows only after Confirm', async () => {
    await mount();
    upload('september.csv', signedCsv);
    expect(await screen.findByText(/3 transactions found\. Review the first few transactions before adding them\./)).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ['2026-09-02', 'LOBLAWS TORONTO', '-$82.15'],
      ['2026-09-05', 'PAYROLL DEPOSIT ACME', '$2,500.00'],
      ['2026-09-09', 'STARBUCKS', '-$6.45'],
    ]);
    expect(rows()).toBe('0');
    expect(save).not.toHaveBeenCalled();
    await confirm();
    expect(await screen.findByText('3 new transactions added.')).toBeInTheDocument();
    expect(rows()).toBe('3');
    expect(toast.success).toHaveBeenCalledWith('3 transactions added.', withUndo);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0]).toMatchObject({ sourceFormat: 'csv' });
    expect(savedBatches()[0]!.map(t => [t.date, t.amount, t.currency, t.sample])).toEqual([
      ['2026-09-02', -8215, 'CAD', false],
      ['2026-09-05', 250000, 'CAD', false],
      ['2026-09-09', -645, 'CAD', false],
    ]);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('previews a Quicken (QFX) download and adds it like a CSV', async () => {
    await mount();
    upload('chequing.qfx', 'OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD<BANKACCTFROM><ACCTID>5678901234</BANKACCTFROM><BANKTRANLIST>\n<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260902<TRNAMT>-82.15<FITID>1<NAME>LOBLAWS TORONTO</STMTTRN>\n<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260905<TRNAMT>2500.00<FITID>2<NAME>PAYROLL DEPOSIT ACME</STMTTRN>\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>');
    expect(await screen.findByText(/2 transactions found\./)).toBeInTheDocument();
    expect(screen.getByText('Bank download (OFX/QFX)')).toBeInTheDocument();
    expect(previewRows()).toEqual([['2026-09-02', 'LOBLAWS TORONTO', '-$82.15'], ['2026-09-05', 'PAYROLL DEPOSIT ACME', '$2,500.00']]);
    await confirm();
    expect(await screen.findByText('2 new transactions added.')).toBeInTheDocument();
    expect(savedBatches()[0]!.map(t => [t.date, t.amount])).toEqual([['2026-09-02', -8215], ['2026-09-05', 250000]]);
    expect(JSON.stringify(savedBatches()[0])).not.toContain('5678901234');
  });

  it('adds nothing when the review is cancelled', async () => {
    await mount();
    upload('september.csv', signedCsv);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel statement review' }));
    expect(screen.queryByRole('table')).toBeNull();
    expect(rows()).toBe('0');
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty file', ''],
    ['a file with only blank lines', '\n\n  \n'],
    ['a header with no rows', 'Date,Description,Amount\n'],
  ])('explains %s kindly and adds nothing', async (_, content) => {
    await mount();
    upload('empty.csv', content);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('We couldn’t find any transactions in this file. Export a CSV of your account activity from online banking and try again.'));
    expect(screen.queryByRole('table')).toBeNull();
    expect(rows()).toBe('0');
    expect(save).not.toHaveBeenCalled();
  });

  it.each(['statement.xlsx', 'statement.txt', 'statement'])('refuses an unsupported file (%s) kindly and adds nothing', async name => {
    await mount();
    upload(name, signedCsv);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That file type isn’t supported. Choose a CSV, OFX/QFX or PDF download from your bank.'));
    expect(screen.queryByRole('table')).toBeNull();
    expect(rows()).toBe('0');
  });

  it('cannot add a CSV whose contents are not a statement', async () => {
    await mount();
    upload('photo.csv', '\u0089PNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR\u0000\u0000\u0001');
    // Unreadable columns go to the column picker with nothing found, and Confirm refuses kindly.
    expect(await screen.findByText(/0 transactions found\. Please confirm the columns and sign convention before importing\./)).toBeInTheDocument();
    await confirm();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No readable transactions found. Try exporting a CSV from your bank.'));
    expect(rows()).toBe('0');
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a file over 20 MB before reading it', async () => {
    await mount();
    upload('huge.csv', signedCsv, 20 * 1024 * 1024 + 1);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Please use a statement smaller than 20 MB.'));
    expect(screen.queryByRole('table')).toBeNull();
    expect(rows()).toBe('0');
  });

  const bigCsv = ['Date,Description,Amount', ...Array.from({ length: 5001 }, (_, i) => `2026-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, '0')},LOBLAWS TORONTO,-${(1 + i / 100).toFixed(2)}`)].join('\n');

  it('adds nothing when a signed-in upload is over the 5,000-row limit the server accepts', async () => {
    await mount();
    upload('five-years.csv', bigCsv);
    expect(await screen.findByText(/5001 transactions found/)).toBeInTheDocument();
    await confirm();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(save).not.toHaveBeenCalled();
    expect(rows()).toBe('0');
    expect(screen.queryByText(/new transactions added/)).toBeNull();
  });

  // Over 5,000 rows, the upload is stopped before it reaches the server, with one plain-language message that names the limit and shows no raw JSON check error.
  it('explains the 5,000-row limit in plain words', async () => {
    await mount();
    upload('five-years.csv', bigCsv);
    await confirm();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error.mock.calls[0]![0]).toMatch(/5,000/);
    expect(toast.error.mock.calls[0]![0]).not.toMatch(/[[{"]/);
  });

  it('numbers the columns of a headerless CSV and imports after the picker is confirmed', async () => {
    await mount();
    upload('no-header.csv', [
      '2026-09-02,LOBLAWS TORONTO,-82.15,1417.85',
      '2026-09-05,PAYROLL DEPOSIT ACME,2500.00,3917.85',
      '2026-09-09,STARBUCKS,-6.45,3911.40',
    ].join('\n'));
    expect(await screen.findByText(/This file has no header row, so its columns are numbered in the order they appear\./)).toBeInTheDocument();
    const dateColumn = screen.getByLabelText(/^Date column/);
    expect(within(dateColumn).getAllByRole('option').map(option => option.textContent)).toEqual(['Not used', 'Column 1', 'Column 2', 'Column 3', 'Column 4']);
    expect(dateColumn).toHaveValue('Column 1');
    expect(screen.getByLabelText(/^Description column/)).toHaveValue('Column 2');
    // The running balance after the amount is never guessed as the amount.
    expect(screen.getByLabelText(/^Signed amount column/)).toHaveValue('Column 3');
    expect(previewRows().map(row => row[2])).toEqual(['-$82.15', '$2,500.00', '-$6.45']);
    fireEvent.change(screen.getByLabelText(/^Signed amount column/), { target: { value: 'Column 4' } });
    expect(previewRows().map(row => row[2])).toEqual(['$1,417.85', '$3,917.85', '$3,911.40']);
    fireEvent.change(screen.getByLabelText(/^Signed amount column/), { target: { value: 'Column 3' } });
    await confirm();
    expect(await screen.findByText('3 new transactions added.')).toBeInTheDocument();
    expect(savedBatches()[0]!.map(t => [t.description, t.amount])).toEqual([['LOBLAWS TORONTO', -8215], ['PAYROLL DEPOSIT ACME', 250000], ['STARBUCKS', -645]]);
  });

  const cardCsv = [
    'Date,Description,Amount',
    '2026-09-02,LOBLAWS TORONTO,82.15',
    '2026-09-04,SHELL OIL,60.00',
    '2026-09-09,STARBUCKS,6.45',
    '2026-09-15,PAYMENT - THANK YOU,-148.60',
  ].join('\n');

  it('asks whether positive card purchases are spending and, by default, adds them as spending', async () => {
    await mount();
    upload('card.csv', cardCsv);
    const question = await screen.findByRole('group', { name: 'Purchases on this file are positive numbers. Treat them as spending?' });
    expect(within(question).getByRole('radio', { name: 'Yes, positive amounts are spending' })).toBeChecked();
    expect(screen.getByText(/Answer the question below, then review the first few transactions\./)).toBeInTheDocument();
    expect(previewRows().map(row => row[2])).toEqual(['-$82.15', '-$60.00', '-$6.45', '$148.60']);
    await confirm();
    expect(await screen.findByText('4 new transactions added.')).toBeInTheDocument();
    expect(savedBatches()[0]!.map(t => t.amount)).toEqual([-8215, -6000, -645, 14860]);
  });

  it('keeps positive amounts as money in when the answer is No', async () => {
    await mount();
    upload('card.csv', cardCsv);
    fireEvent.click(await screen.findByRole('radio', { name: 'No, positive amounts are money in' }));
    expect(screen.getByRole('radio', { name: 'Yes, positive amounts are spending' })).not.toBeChecked();
    expect(previewRows().map(row => row[2])).toEqual(['$82.15', '$60.00', '$6.45', '-$148.60']);
    await confirm();
    expect(await screen.findByText('4 new transactions added.')).toBeInTheDocument();
    expect(savedBatches()[0]!.map(t => t.amount)).toEqual([8215, 6000, 645, -14860]);
  });

  it('skips rows already in the workspace on a second upload', async () => {
    await mount();
    upload('september.csv', signedCsv);
    await confirm();
    expect(await screen.findByText('3 new transactions added.')).toBeInTheDocument();
    upload('september.csv', signedCsv);
    await confirm();
    expect(await screen.findByText('0 new transactions added.')).toBeInTheDocument();
    expect(toast.success).toHaveBeenLastCalledWith('Nothing new to add: all 3 transactions are already in your workspace.', undefined);
    expect(rows()).toBe('3');
    expect(save).toHaveBeenCalledTimes(1);
    upload('overlap.csv', `${signedCsv}\n2026-09-12,SHELL OIL,-60.00`);
    await confirm();
    expect(await screen.findByText('1 new transactions added.')).toBeInTheDocument();
    expect(toast.success).toHaveBeenLastCalledWith('1 transaction added. 3 already in your workspace were skipped.', withUndo);
    expect(rows()).toBe('4');
  });

  it('Undo on the added message removes only what that upload added, from the account too', async () => {
    await mount();
    upload('september.csv', signedCsv);
    await confirm();
    expect(await screen.findByText('3 new transactions added.')).toBeInTheDocument();
    upload('overlap.csv', `${signedCsv}\n2026-09-12,SHELL OIL,-60.00`);
    await confirm();
    await waitFor(() => expect(rows()).toBe('4'));
    const [, options] = toast.success.mock.calls.at(-1) as [string, { action: { onClick: () => void } }];
    options.action.onClick();
    await waitFor(() => expect(rows()).toBe('3'));
    expect(remove).toHaveBeenCalledTimes(1);
    const removedIds = (remove.mock.calls[0]![0] as { ids: string[] }).ids;
    expect(removedIds).toHaveLength(1);
    expect(removedIds[0]).toContain('2026-09-12');
    expect(toast.success).toHaveBeenLastCalledWith('Upload undone. 1 transaction removed.');
  });

  it('offers no Undo when nothing new was added', async () => {
    await mount();
    upload('september.csv', signedCsv);
    await confirm();
    upload('september.csv', signedCsv);
    await confirm();
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith('Nothing new to add: all 3 transactions are already in your workspace.', undefined));
  });

  it('reads month-name dates and DR/CR amounts', async () => {
    await mount();
    upload('odd.csv', [
      'Date,Description,Amount',
      '1 Sep 2026,LOBLAWS TORONTO,12.34 DR',
      '"Sep 3, 2026",STARBUCKS,5.00 DR',
      '15-Sep-2026,PAYROLL DEPOSIT ACME,"2,500.00 CR"',
      'September 20 2026,SHELL OIL,($45.10)',
    ].join('\n'));
    expect(await screen.findByText(/4 transactions found\. Review the first few transactions before adding them\./)).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ['2026-09-01', 'LOBLAWS TORONTO', '-$12.34'],
      ['2026-09-03', 'STARBUCKS', '-$5.00'],
      ['2026-09-15', 'PAYROLL DEPOSIT ACME', '$2,500.00'],
      ['2026-09-20', 'SHELL OIL', '-$45.10'],
    ]);
    await confirm();
    expect(await screen.findByText('4 new transactions added.')).toBeInTheDocument();
    expect(savedBatches()[0]!.map(t => [t.date, t.amount])).toEqual([['2026-09-01', -1234], ['2026-09-03', -500], ['2026-09-15', 250000], ['2026-09-20', -4510]]);
  });
});
