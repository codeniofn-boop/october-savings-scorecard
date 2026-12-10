import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '@/components/savings/account-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/settings')({ head: () => pageHead('Privacy and settings', 'Manage sample records and understand how Pocketplan handles your financial information.', { path: '/settings' }), component: SettingsPage });
