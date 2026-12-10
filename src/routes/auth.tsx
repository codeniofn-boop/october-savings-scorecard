import { createFileRoute } from '@tanstack/react-router';
import { AuthPage } from '@/components/savings/account-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/auth')({ head: () => pageHead('Your private account', 'Sign in or create a free account to keep your savings plan, goal and progress.'), component: AuthPage });
