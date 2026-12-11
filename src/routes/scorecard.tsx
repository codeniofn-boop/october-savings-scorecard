import { createFileRoute } from '@tanstack/react-router';
import { MonthlyCheckInPage } from '@/components/savings/monthly-page';
import { pageHead } from '@/lib/page-head';

// ?month=2026-09 opens the check-in on that month (from the Overview's next step).
const readSearch = (search: Record<string, unknown>): { month?: string } => typeof search['month'] === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(search['month']) ? { month: search['month'] } : {};
export const Route = createFileRoute('/scorecard')({ validateSearch: readSearch, head: () => pageHead('Monthly check-in', 'See how your month went against your usual, confirm what you put aside, and track your savings goal.', { path: '/scorecard' }), component: MonthlyCheckInPage });
