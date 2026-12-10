import { createFileRoute } from '@tanstack/react-router';
import { UploadPage } from '@/components/savings/pages';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/upload')({ head: () => pageHead('Upload statements', 'Read bank statements privately on your device and review transactions before adding them.', { path: '/upload' }), component: UploadPage });
