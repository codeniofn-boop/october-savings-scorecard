import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { Transaction } from '@/domain/engine';
import { NextStepCard } from './next-step';

const { state } = vi.hoisted(() => ({ state: { analysis: [] as Transaction[], scorecards: [] as { month: string; currency: string }[] } }));
vi.mock('./workspace', () => ({ useWorkspace: () => ({ ...state, currency: 'CAD' }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, search, children }: { to: string; search?: Record<string, string>; children: ReactNode }) => <a href={`${to}${search ? `?${new URLSearchParams(search)}` : ''}`}>{children}</a>,
}));

const row = (date: string, sample = false): Transaction => ({ id: date, date, merchant: 'loblaws', description: 'LOBLAWS', amount: -5000, currency: 'CAD', category: 'groceries', excluded: false, sample });
const today = new Date('2026-10-14T12:00:00Z');

describe('Overview next step', () => {
  it('links to the check-in for the month that needs one', () => {
    state.analysis = [row('2026-08-10'), row('2026-09-10')]; state.scorecards = [{ month: '2026-08-01', currency: 'CAD' }];
    render(<NextStepCard today={today} />);
    expect(screen.getByRole('heading', { name: 'Check in on September' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start check-in/ })).toHaveAttribute('href', '/scorecard?month=2026-09');
  });
  it('asks for the next statement when everything is checked in and that month has ended', () => {
    state.analysis = [row('2026-08-10')]; state.scorecards = [{ month: '2026-08-01', currency: 'CAD' }];
    render(<NextStepCard today={today} />);
    expect(screen.getByRole('heading', { name: 'Add your September statement' })).toBeInTheDocument();
  });
  it('stays hidden for sample data, which has no real months to follow up', () => {
    state.analysis = [row('2026-08-10', true)]; state.scorecards = [];
    const { container } = render(<NextStepCard today={today} />);
    expect(container).toBeEmptyDOMElement();
  });
});
