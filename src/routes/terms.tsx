import { createFileRoute } from '@tanstack/react-router';
import { TermsPage } from '@/components/savings/legal-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/terms')({ head: () => pageHead('Terms of use', 'The simple rules for using Pocketplan, a free informational savings tool. Not financial advice.', { path: '/terms', index: true }), component: TermsPage });
