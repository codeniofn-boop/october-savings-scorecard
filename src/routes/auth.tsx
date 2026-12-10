import { createFileRoute } from '@tanstack/react-router';
import { AuthPage } from '@/components/savings/account-pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/auth')({ head: () => pageHead('Your private account', 'Access your personal savings workspace with secure email and password accounts when connected.'), component: AuthPage });
