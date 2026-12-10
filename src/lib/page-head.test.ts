import { describe, expect, it } from 'vitest';
import { pageHead } from './page-head';

describe('Page head', () => {
  it('keeps app pages out of search by default', () => {
    const head = pageHead('Transactions', 'Review purchases.', { path: '/transactions' });
    expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex' });
    expect(head.links).toEqual([{ rel: 'canonical', href: 'https://poktplan.lovable.app/transactions' }]);
  });
  it('lets public pages be indexed and shares a preview image', () => {
    const head = pageHead('Privacy policy', 'What we store.', { path: '/privacy', index: true });
    expect(head.meta.some(m => 'name' in m && m.name === 'robots')).toBe(false);
    expect(head.meta).toContainEqual({ property: 'og:image', content: 'https://poktplan.lovable.app/og-image.png' });
    expect(head.meta).toContainEqual({ title: 'Privacy policy · Pocketplan' });
  });
});
