import { createFileRoute } from '@tanstack/react-router';
import { ResetPasswordPage } from '@/components/savings/pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/reset-password')({ head: () => pageHead('Password recovery', 'Recover access to your private Pocketplan savings account when accounts are connected.'), component: ResetPasswordPage });
