import { siteUrl } from './site';

/** Title, description and share tags for one page. Pages are kept out of search unless `index` is set. */
export function pageHead(title: string, description: string, { path, index = false }: { path?: string; index?: boolean } = {}) {
  const fullTitle = `${title} · Pocketplan`;
  const image = `${siteUrl}/og-image.png`;
  return {
    meta: [
      { title: fullTitle },
      { name: 'description', content: description },
      ...(index ? [] : [{ name: 'robots', content: 'noindex' }]),
      { property: 'og:title', content: fullTitle },
      { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Pocketplan' },
      { property: 'og:image', content: image },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      ...(path ? [{ property: 'og:url', content: `${siteUrl}${path}` }] : []),
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: fullTitle },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
    ],
    links: path ? [{ rel: 'canonical', href: `${siteUrl}${path}` }] : [],
  };
}
