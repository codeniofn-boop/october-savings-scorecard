import { createFileRoute } from '@tanstack/react-router';
import { HelpPage } from '@/components/savings/legal-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/help')({ head: () => pageHead('Help', 'Quick answers about uploading statements, the savings report, the AI report, sample data and deleting your account.', { path: '/help', index: true }), component: HelpPage });
