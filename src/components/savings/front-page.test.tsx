import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { FrontPage, showFrontPage } from './front-page';

vi.mock('@tanstack/react-router', async original => ({
  ...await original<object>(),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

describe('Front page for new visitors', () => {
  it('shows only to signed-out visitors with nothing added yet', () => {
    expect(showFrontPage({ ready: true, isAuthenticated: false, count: 0 })).toBe(true);
    expect(showFrontPage({ ready: true, isAuthenticated: true, count: 0 })).toBe(false);
    expect(showFrontPage({ ready: true, isAuthenticated: false, count: 12 })).toBe(false);
    expect(showFrontPage({ ready: false, isAuthenticated: false, count: 0 })).toBe(false);
  });
  it('says what Pocketplan does, how it works and how your data is handled', () => {
    render(<FrontPage onTrySample={() => {}} busy={false} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/savings plan from your bank statements/i);
    expect(screen.getAllByText(/no bank login/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('link', { name: /upload a statement/i })).toHaveAttribute('href', '/upload');
    expect(screen.getByRole('link', { name: /privacy policy/i })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/auth');
  });
  it('loads the sample when asked, and waits while the workspace is busy', () => {
    const onTrySample = vi.fn();
    const { rerender } = render(<FrontPage onTrySample={onTrySample} busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: /try with sample data/i }));
    expect(onTrySample).toHaveBeenCalledTimes(1);
    rerender(<FrontPage onTrySample={onTrySample} busy />);
    expect(screen.getByRole('button', { name: /try with sample data/i })).toBeDisabled();
  });
});
