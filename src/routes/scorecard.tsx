import { createFileRoute } from '@tanstack/react-router';
import { QuarterlyScorecardPage } from '@/components/savings/quarterly-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/scorecard')({ head: () => pageHead('Monthly scorecard', 'Compare your commitments with actual spending and see your updated savings progress.', { path: '/scorecard' }), component: QuarterlyScorecardPage });
