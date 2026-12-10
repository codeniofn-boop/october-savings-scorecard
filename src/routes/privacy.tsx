import { createFileRoute } from '@tanstack/react-router';
import { PrivacyPage } from '@/components/savings/legal-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/privacy')({ head: () => pageHead('Privacy policy', 'What Pocketplan stores, where it goes, the optional AI report and map lookups, and how to delete your data.', { path: '/privacy', index: true }), component: PrivacyPage });
