import { createFileRoute } from '@tanstack/react-router';
import { Overview } from '@/components/savings/overview';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/')({ head: () => pageHead('Your private savings plan', 'Upload your bank statements and get a private, ranked plan to save money each month. Statements are read on your device.', { path: '/', index: true }), component: Overview });
