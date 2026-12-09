import { createFileRoute } from '@tanstack/react-router';
import { Overview } from '@/components/savings/overview';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/')({ head: () => pageHead('Overview', 'Your monthly spending, savings potential, and personal savings goal in one clear view.'), component: Overview });
