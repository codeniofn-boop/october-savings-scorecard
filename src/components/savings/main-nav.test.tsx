import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { MainNav, navigationGroups } from './main-nav';

vi.mock('@tanstack/react-router', async original => ({
  ...await original<object>(),
  Link: ({ to, children, onClick, ...rest }: { to: string; children: ReactNode; onClick?: () => void }) => <a href={to} onClick={e => { e.preventDefault(); onClick?.(); }} {...rest}>{children}</a>,
}));

describe('Main menu in four areas', () => {
  it('groups every page under This month, Plan, Progress and Your data, each page once', () => {
    expect(navigationGroups.map(g => g.label)).toEqual(['This month', 'Plan', 'Progress', 'Your data']);
    const routes = navigationGroups.flatMap(g => g.items.map(i => i.to));
    expect(routes).toEqual(['/', '/scorecard', '/report', '/commitments', '/goal', '/upload', '/transactions', '/profile']);
    expect(new Set(routes).size).toBe(routes.length);
    const icons = navigationGroups.flatMap(g => g.items.map(i => i.icon));
    expect(new Set(icons).size).toBe(icons.length);
  });
  it('labels each area for screen readers and marks the current page', () => {
    render(<MainNav pathname="/scorecard" onNavigate={() => {}} />);
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    for (const name of ['This month', 'Plan', 'Progress', 'Your data']) expect(within(nav).getByRole('list', { name })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: /monthly check-in/i })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: /overview/i })).not.toHaveAttribute('aria-current');
  });
  it('closes the phone menu when a page is chosen', () => {
    const onNavigate = vi.fn();
    render(<MainNav pathname="/" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('link', { name: /transactions/i }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
