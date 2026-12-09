import { createFileRoute } from '@tanstack/react-router';
import { CommitmentsPage } from '@/components/savings/pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/commitments')({ head: () => pageHead('Your commitments', 'Choose manageable savings changes with concrete monthly targets.'), component: CommitmentsPage });
