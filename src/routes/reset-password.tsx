import { createFileRoute } from '@tanstack/react-router';
import { ResetPasswordPage } from '@/components/savings/account-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/reset-password')({ head: () => pageHead('Password recovery', 'Set a new password for your private Pocketplan savings account.', { path: '/reset-password' }), component: ResetPasswordPage });
