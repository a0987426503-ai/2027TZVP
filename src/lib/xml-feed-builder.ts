import {
  allGuideEntries,
  clientGuides,
  nodeProviders,
  scenarioBriefs,
  telemetrySite,
  troubleshootingGuides,
} from './catalog-store.ts';
import { resolveRootOrigin } from './domain-hub.ts';
import { getComparePairs } from './scoring-kernel.ts';

export interface SitemapEntry {
  path: string;
  priority: string;
  changefreq: string;
}

export function escapeXmlText(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildAbsoluteApexUrl(pathWithSlash: string): string {
  const base = resolveRootOrigin().replace(/\/$/, '');
  const cleanPath = pathWithSlash.startsWith('/') ? pathWithSlash : `/${pathWithSlash}`;
  return `${base}${cleanPath}`;
}

export function gatherAllSitemapEntries(): SitemapEntry[] {
  const staticPaths: SitemapEntry[] = [
    { path: '/', priority: '1.0', changefreq: 'daily' },
    { path: '/ranking/', priority: '0.9', changefreq: 'weekly' },
    { path: '/providers/', priority: '0.9', changefreq: 'weekly' },
    { path: '/compare/', priority: '0.8', changefreq: 'weekly' },
    { path: '/recommend/', priority: '0.8', changefreq: 'weekly' },
    { path: '/tier-list/', priority: '0.8', changefreq: 'weekly' },
    { path: '/database/', priority: '0.7', changefreq: 'weekly' },
    { path: '/clients/', priority: '0.8', changefreq: 'monthly' },
    { path: '/guides/', priority: '0.8', changefreq: 'weekly' },
    { path: '/issues/', priority: '0.8', changefreq: 'monthly' },
    { path: '/methodology/', priority: '0.6', changefreq: 'monthly' },
    { path: '/about/', priority: '0.5', changefreq: 'monthly' },
    { path: '/changelog/', priority: '0.5', changefreq: 'weekly' },
    { path: '/disclaimer/', priority: '0.4', changefreq: 'monthly' },
    { path: '/search/', priority: '0.4', changefreq: 'monthly' },
  ];

  const dynamicPaths: SitemapEntry[] = [
    ...nodeProviders.map((p) => ({
      path: `/reviews/${p.slug}/`,
      priority: p.featured ? '0.8' : '0.7',
      changefreq: 'weekly',
    })),
    ...getComparePairs().map((pair) => ({
      path: `/compare/${pair.pairSlug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
    ...scenarioBriefs.map((t) => ({
      path: `/recommend/${t.slug}/`,
      priority: '0.7',
      changefreq: 'weekly',
    })),
    ...clientGuides.map((c) => ({
      path: `/clients/${c.slug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
    ...allGuideEntries.map((g) => ({
      path: `/guides/${g.slug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
    ...troubleshootingGuides.map((i) => ({
      path: `/issues/${i.slug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
  ];

  return [...staticPaths, ...dynamicPaths];
}

export function renderSingleFlatSitemap(): Response {
  const entries = gatherAllSitemapEntries();
  const lastmod = telemetrySite.data_updated_at;
  const rows = entries
    .map(
      (item) => [
        '  <url>',
        `    <loc>${escapeXmlText(buildAbsoluteApexUrl(item.path))}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${item.changefreq}</changefreq>`,
        `    <priority>${item.priority}</priority>`,
        '  </url>',
      ].join('\n'),
    )
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    rows,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}

export function renderRssFeedXml(): Response {
  const origin = resolveRootOrigin();
  const updatedIso = `${telemetrySite.data_updated_at}T08:00:00+08:00`;
  const items = [
    ...allGuideEntries.map((entry) => ({
      title: entry.doc.title,
      link: buildAbsoluteApexUrl(`/guides/${entry.slug}/`),
      description: entry.doc.summary,
      pubDate: updatedIso,
    })),
    ...clientGuides.map((c) => ({
      title: c.title,
      link: buildAbsoluteApexUrl(`/clients/${c.slug}/`),
      description: c.summary,
      pubDate: updatedIso,
    })),
    ...troubleshootingGuides.map((i) => ({
      title: i.title,
      link: buildAbsoluteApexUrl(`/issues/${i.slug}/`),
      description: i.summary,
      pubDate: updatedIso,
    })),
  ];

  const itemsXml = items
    .map((item) =>
      [
        '    <item>',
        `      <title>${escapeXmlText(item.title)}</title>`,
        `      <link>${escapeXmlText(item.link)}</link>`,
        `      <guid isPermaLink="true">${escapeXmlText(item.link)}</guid>`,
        `      <description>${escapeXmlText(item.description)}</description>`,
        `      <pubDate>${new Date(item.pubDate).toUTCString()}</pubDate>`,
        '    </item>',
      ].join('\n'),
    )
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXmlText(telemetrySite.site_name)}</title>`,
    `    <link>${escapeXmlText(origin)}/</link>`,
    `    <description>${escapeXmlText(telemetrySite.site_tagline)}</description>`,
    '    <language>zh-cn</language>',
    `    <atom:link href="${escapeXmlText(buildAbsoluteApexUrl('/feed.xml'))}" rel="self" type="application/rss+xml" />`,
    itemsXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
