import { createFileRoute } from '@tanstack/react-router';
import { MonthlyCheckInPage } from '@/components/savings/monthly-page';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/scorecard')({ head: () => pageHead('Monthly check-in', 'See how your month went against your usual, confirm what you put aside, and track your savings goal.', { path: '/scorecard' }), component: MonthlyCheckInPage });
