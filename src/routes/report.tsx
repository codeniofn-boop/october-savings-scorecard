import { createFileRoute } from '@tanstack/react-router';
import { QuarterlyReportPage } from '@/components/savings/quarterly-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/report')({ head: () => pageHead('Quarterly savings report', 'Explore rolling three-month merchant groups, ranked savings strategies, spending flags, and previous-quarter comparisons.'), component: QuarterlyReportPage });
