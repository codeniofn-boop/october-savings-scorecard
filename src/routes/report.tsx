import { createFileRoute } from '@tanstack/react-router';
import { QuarterlyReportPage } from '@/components/savings/quarterly-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/report')({ head: () => pageHead('Quarterly savings report', 'Your last three months of spending, ranked ways to save, and how it compares with the quarter before.', { path: '/report' }), component: QuarterlyReportPage });
