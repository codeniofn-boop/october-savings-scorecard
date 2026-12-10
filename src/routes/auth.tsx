import { createFileRoute } from '@tanstack/react-router';
import { AuthPage } from '@/components/savings/account-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/auth')({ head: () => pageHead('Sign in', 'Sign in or create a free account to keep your savings plan, goal and progress.', { path: '/auth', index: true }), component: AuthPage });
