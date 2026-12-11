import { createFileRoute } from '@tanstack/react-router';
import { TransactionsPage } from '@/components/savings/pages';
import { pageHead } from '@/lib/page-head';
import { readTransactionsSearch } from '@/lib/transactions-view';
export const Route = createFileRoute('/transactions')({ validateSearch: readTransactionsSearch, head: () => pageHead('Transactions', 'Review and correct merchant categories in your Pocketplan savings workspace.', { path: '/transactions' }), component: TransactionsPage });
