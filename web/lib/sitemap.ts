import {
  listPublishableClusters, listBrandHubs, listTypeHubs, listContentDates, contentDateKey, clusterPath, brandHubPath,
} from './price-guide';
import { SITE_URL as BASE } from './site';

/**
 * Builds and renders /sitemap.xml. Lives outside the route file because a
 * Next route module may only export HTTP methods and segment config.
 */

export type Entry = {
  url: string;
  lastModified?: Date;
  changeFrequency: 'daily' | 'monthly' | 'yearly';
  priority: number;
};

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/**
 * The last day a change to the guide templates altered every page at once
 * (titles, headings, page sections). A page's <lastmod> is never older than
 * this, because the page did change that day even if its maker's listings
 * did not. Bump it only for a site-wide visible change, never as a nudge.
 * 2026-11-03: hand-tool titles switched to the "values / worth" wording.
 * 2026-12-13: one title format for every page (guideTitle).
 * 2026-12-21: category pages rebuilt; shared explanations moved to
 *   /guide/methodology.
 */
export const GUIDE_TEMPLATE_CHANGED = new Date('2026-12-21T00:00:00Z');

export async function buildEntries(): Promise<Entry[]> {
  const [clusters, hubs, types, dates] = await Promise.all([
    listPublishableClusters({ indexableOnly: true }),
    listBrandHubs({ indexableOnly: true }),
    listTypeHubs({ indexableOnly: true }),
    listContentDates(),
  ]);

  // Pages with more sold evidence are the ones worth crawling first.
  const maxSold = Math.max(1, ...clusters.map((c) => c.sold_count));

  // lastModified is when the page's evidence last changed: the newest
  // listing or sale recorded for that maker (listContentDates). A type hub
  // takes the newest date among its makers, a brand hub the newest among its
  // types, and the two index pages the newest of all. Until 2026-12-12 this
  // was the stats rebuild's timestamp, identical for every URL every night.
  // No page is dated before the last site-wide template change.
  const newest = (a: Date | undefined, b: Date | undefined) => (!a ? b : !b ? a : a > b ? a : b);
  const page = (d: Date | undefined) => newest(d, GUIDE_TEMPLATE_CHANGED);
  const byType = new Map<string, Date>();
  const byBrand = new Map<string, Date>();
  let latest: Date | undefined;
  for (const c of clusters) {
    const d = dates.get(contentDateKey(c.canonical_type, c.canonical_brand));
    if (!d) continue;
    byType.set(c.canonical_type, newest(byType.get(c.canonical_type), d)!);
    byBrand.set(c.canonical_brand, newest(byBrand.get(c.canonical_brand), d)!);
    latest = newest(latest, d);
  }

  return [
    { url: `${BASE}/`, changeFrequency: 'daily', priority: 1, lastModified: latest },
    { url: `${BASE}/scan`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/developers`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/developers/policy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE}/guide`, changeFrequency: 'daily', priority: 1, lastModified: latest },
    { url: `${BASE}/guide/methodology`, changeFrequency: 'yearly', priority: 0.5 },
    // Type hubs sit above the maker pages: one page per kind of tool, each
    // backed by every sale of it.
    ...types.map((t): Entry => ({
      url: `${BASE}/guide/${t.typeSlug}`,
      changeFrequency: 'daily',
      priority: 0.9,
      lastModified: page(byType.get(t.canonical_type)),
    })),
    ...hubs.map((h): Entry => ({
      url: `${BASE}${brandHubPath(h.brandSlug)}`,
      changeFrequency: 'daily',
      priority: 0.7,
      lastModified: page(byBrand.get(h.canonical_brand)),
    })),
    ...clusters.map((c): Entry => ({
      url: `${BASE}${clusterPath(c)}`,
      changeFrequency: 'daily',
      priority: Math.round((0.3 + 0.6 * (c.sold_count / maxSold)) * 100) / 100,
      lastModified: page(dates.get(contentDateKey(c.canonical_type, c.canonical_brand))),
    })),
  ];
}

export function renderSitemap(entries: Entry[], generatedAt: Date): string {
  const items = entries.map((e) => {
    const parts = [`<loc>${escapeXml(e.url)}</loc>`];
    if (e.lastModified) parts.push(`<lastmod>${e.lastModified.toISOString()}</lastmod>`);
    parts.push(`<changefreq>${e.changeFrequency}</changefreq>`);
    parts.push(`<priority>${e.priority}</priority>`);
    return `<url>${parts.join('')}</url>`;
  });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<!-- generated ${generatedAt.toISOString()} -->\n` +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    items.join('\n') +
    '\n</urlset>\n'
  );
}
