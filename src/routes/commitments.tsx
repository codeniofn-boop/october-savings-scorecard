import { createFileRoute } from '@tanstack/react-router';
import { QuarterlyCommitmentsPage } from '@/components/savings/quarterly-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/commitments')({ head: () => pageHead('Your commitments', 'Choose manageable savings changes with concrete monthly targets.', { path: '/commitments' }), component: QuarterlyCommitmentsPage });
