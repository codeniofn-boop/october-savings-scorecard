import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Transaction } from '@/domain/engine';
import { deleteTransactionsFn, loadWorkspaceFn, type SavedWorkspace } from '@/lib/savings.functions';
import { recorded } from '@/test/server-fn-recorder';
import { AuthContext } from './auth-context';
import { WorkspaceProvider } from './workspace';
import { TransactionsPage } from './pages';

const { toast, search } = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn() }, search: { value: {} as Record<string, unknown> } }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@tanstack/react-start', async original => {
  const { withRecordedServerFns } = await import('@/test/server-fn-recorder');
  return withRecordedServerFns(await original<object>());
});
vi.mock('@tanstack/react-router', async original => ({
  ...await original<object>(),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
  useSearch: () => search.value,
}));

const row = (id: string, date: string, merchant: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, date, merchant, description, amount, currency: 'CAD', category: amount > 0 ? 'income' : 'groceries', excluded: false, sample: false, ...extra });
const saved: SavedWorkspace = {
  transactions: [
    row('a', '2026-08-30', 'loblaws', 'LOBLAWS #1234', -6210),
    row('b', '2026-09-03', 'tim hortons', 'TIM HORTONS #2241', -485, { category: 'dining' }),
    row('c', '2026-09-15', 'payroll deposit', 'PAYROLL DEPOSIT', 210000),
    row('d', '2026-09-20', 'rbc visa', 'Bill payment - RBC VISA', -50000, { excluded: true, category: 'other' }),
  ],
  goals: [], commitments: [], rules: {}, scorecards: [], reviews: [], profile: null,
};
const remove = vi.fn();

async function mount() {
  render(<AuthContext.Provider value={{ user: { id: 'user-a' } as User, ready: true, signOut: async () => {} }}>
    <WorkspaceProvider><TransactionsPage /></WorkspaceProvider>
  </AuthContext.Provider>);
  await screen.findByRole('table');
}
const stores = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map(r => r.querySelector('strong')?.textContent);

describe('Transactions page', () => {
  beforeEach(() => {
    search.value = {};
    toast.success.mockReset(); toast.error.mockReset();
    remove.mockReset().mockResolvedValue({ removed: 1 });
    recorded(loadWorkspaceFn).stub = async () => saved;
    recorded(deleteTransactionsFn).stub = remove;
  });

  it('shows what the list adds up to, leaving out card payments', async () => {
    await mount();
    expect(screen.getByText(/spent/).textContent).toContain('$66.95');
    expect(screen.getByText(/spent/).textContent).toContain('$2,100.00');
  });

  it('opens on the month and category a link asks for', async () => {
    search.value = { month: '2026-09', category: 'dining' };
    await mount();
    expect(stores()).toEqual(['Tim Hortons']);
    expect(screen.getByLabelText('Filter month')).toHaveValue('2026-09');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(stores()).toHaveLength(4);
  });

  it('removes one transaction only after you confirm, from the account too', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: /^Remove Loblaws/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Remove Loblaws/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(stores()).not.toContain('Loblaws'));
    expect(remove).toHaveBeenCalledWith({ ids: ['a'] });
    expect(toast.success).toHaveBeenCalledWith('Transaction removed.');
  });

  it('keeps the row and says so when the account copy cannot be removed', async () => {
    remove.mockRejectedValue(new Error('Those transactions could not be removed. Try again in a moment.'));
    await mount();
    fireEvent.click(screen.getByRole('button', { name: /^Remove Loblaws/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Those transactions could not be removed. Try again in a moment.'));
    expect(stores()).toContain('Loblaws');
  });
});
