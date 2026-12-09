import { createFileRoute } from '@tanstack/react-router';
import { ReportPage } from '@/components/savings/pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/report')({ head: () => pageHead('Spending report', 'See spending patterns, recurring charges, and a numeric plan based on your own history.'), component: ReportPage });
