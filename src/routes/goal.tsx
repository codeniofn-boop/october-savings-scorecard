import { createFileRoute } from '@tanstack/react-router';
import { GoalPage } from '@/components/savings/pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/goal')({ head: () => pageHead('Your savings goal', 'Set your target amount, date, and take-home income for a concrete personal savings plan.', { path: '/goal' }), component: GoalPage });
