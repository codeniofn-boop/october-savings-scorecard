import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import type { Commitment, Goal, Transaction } from '@/domain/engine';
import type { SavedScorecard } from '@/lib/savings.functions';
import { WorkspaceContext, type Workspace } from './workspace-context';
import { MonthlyCheckInPage } from './monthly-page';

const { toast } = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('sonner', () => ({ toast }));
const { linkSearch } = vi.hoisted(() => ({ linkSearch: { value: {} as Record<string, unknown> } }));
vi.mock('@tanstack/react-router', async original => ({
  ...await original<object>(),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
  useSearch: () => linkSearch.value,
}));

const goal: Goal = { name: 'Emergency fund', amount: 500000, date: '2027-06-01', income: null, startingSavings: 0, currency: 'CAD' };
let next = 0;
const row = (date: string, description: string, dollars: number, category: Transaction['category'], merchant = description.toLowerCase()): Transaction =>
  ({ id: `t${++next}`, date, merchant, description, amount: Math.round(dollars * 100), currency: 'CAD', category, excluded: false, sample: false });

/** A month of a chequing account: pay, rent, groceries, gas, two pizzas and eight coffees, spread over the whole month. */
function month(m: string, groceries: number, withIncome = true): Transaction[] {
  return [
    ...(withIncome ? [row(`${m}-01`, 'PAYROLL DEPOSIT ACME', 3000, 'income'), row(`${m}-01`, 'RENT GREENWOOD PROPERTIES', -1500, 'housing')] : []),
    row(`${m}-05`, 'LOBLAWS', -groceries, 'groceries'),
    row(`${m}-19`, 'LOBLAWS', -groceries, 'groceries'),
    ...[2, 5, 8, 11, 14, 17, 20, 23].map(day => row(`${m}-${String(day).padStart(2, '0')}`, 'STARBUCKS', -6, 'dining')),
    row(`${m}-09`, 'PIZZA PIZZA', -25, 'dining'),
    row(`${m}-21`, 'PIZZA PIZZA', -25, 'dining'),
    row(`${m}-26`, 'SHELL', -60, 'transport'),
  ];
}
// July to September come from a chequing account; October is a credit card statement with no income on it.
const transactions = [...month('2026-07', 100), ...month('2026-08', 100), ...month('2026-09', 150), ...month('2026-10', 100, false)];

const saveScorecard = vi.fn<Workspace['saveScorecard']>();
const toggleCommitment = vi.fn<Workspace['toggleCommitment']>();

/** The parts of the workspace the check-in reads, kept in state the way the real provider keeps them. */
function Harness({ signedIn }: { signedIn: boolean }) {
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [scorecards, setScorecards] = useState<SavedScorecard[]>([]);
  const value: Workspace = {
    transactions, analysis: transactions, goal, commitments, scorecards, reviews: [], currency: 'CAD', setCurrency: () => {},
    ready: true, saving: false, isAuthenticated: signedIn, hasFourth: false,
    updateGoal: async () => true, loadSamples: async () => {}, clearSamples: async () => {}, addTransactions: async () => 0, removeTransactions: async () => true, undoLastUpload: async () => {},
    correctCategory: async () => {}, reviewSuggestion: async () => {}, clearAll: async () => {},
    profile: null, saveProfile: async () => true, deleteProfile: async () => {},
    toggleCommitment: async commitment => {
      await toggleCommitment(commitment);
      setCommitments(previous => previous.some(c => c.id === commitment.id) ? previous.filter(c => c.id !== commitment.id) : [...previous, commitment]);
    },
    saveScorecard: async (m, score) => {
      const ok = await saveScorecard(m, score);
      if (ok) setScorecards(previous => [{ month: m, ...score, currency: 'CAD' }, ...previous.filter(s => s.month !== m)]);
      return ok;
    },
  };
  return <WorkspaceContext.Provider value={value}><MonthlyCheckInPage /></WorkspaceContext.Provider>;
}

const amount = () => screen.getByLabelText(/^Amount \(CAD\)/);
const picker = () => screen.getByLabelText('Month to check in');
const spentCard = () => screen.getByText(/^Spent in/).closest('.summary-card') as HTMLElement;
const finish = () => fireEvent.click(screen.getByRole('button', { name: /Finish check-in|Update check-in/ }));

describe('Monthly check-in screen', () => {
  beforeEach(() => {
    toast.error.mockReset();
    toast.success.mockReset();
    saveScorecard.mockReset().mockResolvedValue(true);
    toggleCommitment.mockReset().mockResolvedValue();
  });

  it('offers every statement month, newest first, and opens on the latest', () => {
    render(<Harness signedIn />);
    expect(within(picker()).getAllByRole('option').map(o => o.textContent)).toEqual(['October 2026', 'September 2026', 'August 2026', 'July 2026']);
    expect(picker()).toHaveValue('2026-10');
    fireEvent.change(picker(), { target: { value: '2026-08' } });
    expect(picker()).toHaveValue('2026-08');
    expect(within(spentCard()).getByText('Spent in Aug')).toBeInTheDocument();
  });

  it('opens on the month a link asks for, and ignores one with no statements', () => {
    linkSearch.value = { month: '2026-09' };
    const first = render(<Harness signedIn />);
    expect(picker()).toHaveValue('2026-09');
    first.unmount();
    linkSearch.value = { month: '2025-01' };
    render(<Harness signedIn />);
    expect(picker()).toHaveValue('2026-10');
    linkSearch.value = {};
  });

  it('compares spending with the usual month', () => {
    render(<Harness signedIn />);
    fireEvent.change(picker(), { target: { value: '2026-09' } });
    // September: rent $1,500 + groceries $300 + gas $60 + pizza $50 + coffee $48; July and August were $100 less on groceries.
    expect(within(spentCard()).getByText('$1,958')).toBeInTheDocument();
    expect(spentCard()).toHaveTextContent('$100 more than your usual $1,858');
    fireEvent.change(picker(), { target: { value: '2026-07' } });
    expect(spentCard()).toHaveTextContent('Your usual appears after your first month.');
    fireEvent.change(picker(), { target: { value: '2026-10' } });
    // October (card only, no rent) against the average of July to September.
    expect(spentCard()).toHaveTextContent('$358');
    expect(spentCard()).toHaveTextContent('$1,533 less than your usual $1,891');
  });

  it('fills in income minus spending, and leaves a card-only month blank', () => {
    render(<Harness signedIn />);
    expect(amount()).toHaveValue(null);
    expect(screen.getByText(/This statement has no income on it, so we can’t work it out\./)).toBeInTheDocument();
    fireEvent.change(picker(), { target: { value: '2026-09' } });
    expect(amount()).toHaveValue(1042);
    expect(screen.getByText(/Your income minus spending was \$1,042\./)).toBeInTheDocument();
  });

  it('saves the check-in when signed in', async () => {
    render(<Harness signedIn />);
    fireEvent.change(picker(), { target: { value: '2026-09' } });
    fireEvent.change(amount(), { target: { value: '500' } });
    finish();
    await waitFor(() => expect(saveScorecard).toHaveBeenCalledTimes(1));
    expect(saveScorecard).toHaveBeenCalledWith('2026-09', expect.objectContaining({ saved: 50000, cumulative: 50000, results: [] }));
    expect(toast.success).toHaveBeenCalledWith('September 2026 check-in saved.');
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(within(picker()).getByRole('option', { name: 'September 2026 · checked in' })).toBeInTheDocument();
    expect(screen.queryByText('Sign in to keep a history of your check-ins.')).toBeNull();
  });

  it('asks for an amount before saving, even when signed in', () => {
    render(<Harness signedIn />);
    finish();
    expect(toast.error).toHaveBeenCalledWith('Enter how much you put aside this month. Use 0 if you didn’t put anything aside.');
    expect(saveScorecard).not.toHaveBeenCalled();
  });

  it('never saves when signed out and says to sign in', () => {
    render(<Harness signedIn={false} />);
    expect(screen.getByText('Sign in to keep a history of your check-ins.')).toBeInTheDocument();
    fireEvent.change(picker(), { target: { value: '2026-09' } });
    finish();
    expect(toast.error).toHaveBeenCalledWith('Sign in to keep your check-ins. Nothing is saved in sample mode.');
    expect(saveScorecard).not.toHaveBeenCalled();
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('lets one challenge be chosen for next month, swapped, and dropped', async () => {
    render(<Harness signedIn />);
    const section = screen.getByRole('heading', { name: 'Try a challenge in November' }).closest('section') as HTMLElement;
    const choices = within(section).getAllByRole('button', { name: 'Take this one' });
    expect(choices.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(choices[0]!);
    await waitFor(() => expect(within(section).getByRole('button', { name: 'Chosen' })).toHaveAttribute('aria-pressed', 'true'));
    const first = toggleCommitment.mock.calls[0]![0];
    expect(first.id).toMatch(/^challenge:/);
    expect(first.startedMonth).toBe('2026-11');
    expect(within(section).getByText(/We'll score it at your November check-in\./)).toBeInTheDocument();
    // Picking another drops the first, so only one challenge is chosen.
    fireEvent.click(within(section).getAllByRole('button', { name: 'Take this one' })[0]!);
    await waitFor(() => expect(toggleCommitment).toHaveBeenCalledTimes(3));
    expect(toggleCommitment.mock.calls[1]![0].id).toBe(first.id);
    expect(toggleCommitment.mock.calls[2]![0].id).not.toBe(first.id);
    expect(within(section).getAllByRole('button', { name: 'Chosen' })).toHaveLength(1);
    fireEvent.click(within(section).getByRole('button', { name: 'Chosen' }));
    await waitFor(() => expect(within(section).queryByRole('button', { name: 'Chosen' })).toBeNull());
  });

  it('suggests challenges only for the latest month', () => {
    render(<Harness signedIn />);
    fireEvent.change(picker(), { target: { value: '2026-09' } });
    expect(screen.queryByRole('heading', { name: /Try a challenge/ })).toBeNull();
  });
});
