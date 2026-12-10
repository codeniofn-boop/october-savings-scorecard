import { createFileRoute } from '@tanstack/react-router';
import { ProfilePage } from '@/components/savings/profile-page';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/profile')({ head: () => pageHead('Your money profile', 'Your likely home area, habits and optional answers, worked out on your device to personalise your savings plan.', { path: '/profile' }), component: ProfilePage });
