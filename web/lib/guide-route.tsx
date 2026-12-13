import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import GuideView from '@/components/GuideView';
import { JsonLd, clusterJsonLd, breadcrumbJsonLd, webPageJsonLd, clusterDatasetJsonLd } from './jsonld';
import { confidenceFor } from './api/prices';
import { SITE_URL } from './site';
import { ogImagePath } from './og-cards';
import {
  getCluster, soldComps, activeListings, relatedClusters, sizeClusters, modelClusters, typeClusters,
  activeAggregate, soldPricePoints, clusterFacts, brandNote, brandHubExists, redirectTarget, isIndexable,
  clusterPhrase, clusterPhraseSingular, clusterPath, money, centsToMoney, SOLD_MIN_FOR_REFERENCE,
  noteFitsPage, slug,
} from './price-guide';

/**
 * URL segments: /guide/{type}/{brand}[/{size | model}[/type-N]]. `third` is a
 * size slug or a model slug (getCluster tells them apart); `fourth` is only
 * ever "type-N" beneath a model.
 */
export type GuideParams = { typeSlug: string; brandSlug: string; third?: string; fourth?: string };

function pathFor(p: GuideParams, grain: string, planeType: number | null) {
  const isModel = grain === 'model-fine' || grain === 'type-fine';
  return clusterPath({
    typeSlug: p.typeSlug, brandSlug: p.brandSlug,
    sizeSlug: isModel ? null : p.third ?? null,
    modelSlug: isModel ? p.third ?? null : null,
    planeType: grain === 'type-fine' ? planeType : null,
  });
}

/**
 * One title format for every guide page, fixed 2026-12-12:
 *
 *   Used {singular} prices: median $X from N sales
 *
 * and, below the 8-sale line, "Used {singular} prices and listings".
 *
 * Between 2026-10-20 and 2026-12-12 the title had three wordings chosen by
 * live data: machine pages switched between "N used ... for sale from $X"
 * and "What used ... sell for" each time the for-sale count crossed three,
 * a 70-character fit rule dropped "from N sales" as the figures changed
 * length, and hand tools had separate maker and model wordings. Search
 * Console recorded 13 distinct titles for one page in three months, and one
 * read "from $9.95" because a part was matched as a saw.
 *
 * So: nothing fast-moving in the title (no for-sale count, no lowest ask),
 * no wording that depends on a count or on length, and the same words as
 * the H1. The median and the sales count stay; they move slowly and they
 * are the evidence. Leave this alone until at least 2027-02-01 so the
 * effect on click-through can be read; when it does change, bump
 * GUIDE_TEMPLATE_CHANGED in lib/sitemap.ts.
 */
export function guideTitle(singular: string, sold: number, median: string | null): string {
  return sold >= SOLD_MIN_FOR_REFERENCE && median
    ? `Used ${singular} prices: median ${median} from ${sold.toLocaleString('en-US')} sales`
    : `Used ${singular} prices and listings`;
}

/** "in 2026" or "from 2024 to 2026", from the sold comps' first and last dates. */
function yearSpan(firstAt: string | null, lastAt: string | null): string | null {
  const y1 = firstAt?.slice(0, 4);
  const y2 = lastAt?.slice(0, 4);
  if (!y1 || !y2) return null;
  return y1 === y2 ? `in ${y1}` : `from ${y1} to ${y2}`;
}

export async function guideMetadata(p: GuideParams): Promise<Metadata> {
  const cluster = await getCluster(p.typeSlug, p.brandSlug, p.third, p.fourth);
  if (!cluster) return { title: 'Not found', robots: { index: false, follow: false } };

  const phrase = clusterPhrase(cluster);           // "Preston moulding planes"
  const singular = clusterPhraseSingular(cluster); // "Preston moulding plane"
  const sold = cluster.sold_count ?? 0;
  const median = money(cluster.sold_p50);
  const p25 = money(cluster.sold_p25);
  const p75 = money(cluster.sold_p75);
  const quotable = sold >= SOLD_MIN_FOR_REFERENCE && median;
  const [agg, facts] = await Promise.all([activeAggregate(cluster), clusterFacts(cluster)]);
  const n = agg.offer_count;
  const low = centsToMoney(agg.low_cents);
  const years = yearSpan(facts.firstAt, facts.lastAt);

  const title = guideTitle(singular, sold, median);

  // The description may carry today's supply; the title may not.
  const supply = n > 0
    ? ` ${n} used ${n === 1 ? singular : phrase} for sale now${low ? ` from ${low}` : ''}.`
    : '';
  const description = quotable
    ? `Used ${phrase} sell for a median of ${median}, with half of sales between ${p25} and ${p75}, from ${sold.toLocaleString('en-US')} recorded sales${years ? ` ${years}` : ''}.${supply} Free alert when one is listed.`
    : `Recorded sales and current listings for used ${phrase}, gathered from dealers, forum classifieds and marketplaces.${supply} Free alert when one is listed.`;

  const path = pathFor(p, cluster.grain, cluster.plane_type_number);

  return {
    title: { absolute: `${title} · Benchlot` },
    description,
    alternates: { canonical: path },
    // Thin pages stay live for the for-sale list and the alert form but are
    // not offered to the index; the sitemap leaves them out for the same reason.
    ...(isIndexable(cluster) ? {} : { robots: { index: false, follow: true } }),
    // One card per page, drawn from the same numbers as the title, so a link
    // pasted into a forum or a chat unfurls with the median on it.
    openGraph: {
      title: `${title} · Benchlot`, description, url: path, type: 'website',
      images: [{ url: ogImagePath(path, cluster.last_built_at), width: 1200, height: 630, alt: `${singular}: used prices on Benchlot` }],
    },
    twitter: { card: 'summary_large_image' },
  };
}

export async function GuideRoute(p: GuideParams) {
  const cluster = await getCluster(p.typeSlug, p.brandSlug, p.third, p.fourth);
  if (!cluster) {
    // A merged brand spelling, a normalised size, or a raw "m-" model key
    // keeps its old URL alive with a 301.
    const to = await redirectTarget(p.typeSlug, p.brandSlug, p.third, p.fourth);
    if (to) permanentRedirect(to);
    notFound();
  }

  // Raw "m-no-4" keys resolve through the model branch of getCluster; make
  // sure they are served at the clean URL only.
  if (p.third?.startsWith('m-')) {
    permanentRedirect(pathFor({ ...p, third: p.third.slice(2) }, cluster.grain, cluster.plane_type_number));
  }

  const [sold, active, related, sizes, models, types, agg, points, facts, note, hub] = await Promise.all([
    soldComps(cluster),
    activeListings(cluster),
    relatedClusters(cluster),
    sizeClusters(cluster),
    modelClusters(cluster),
    typeClusters(cluster),
    activeAggregate(cluster),
    soldPricePoints(cluster),
    clusterFacts(cluster),
    brandNote(cluster.canonical_brand),
    brandHubExists(p.brandSlug),
  ]);

  const path = pathFor(p, cluster.grain, cluster.plane_type_number);
  const url = `${SITE_URL}${path}`;

  // Same trail the visible breadcrumb renders in GuideView.
  const crumbs = [{ name: 'Price guide', path: '/guide' }];
  if (cluster.canonical_type) {
    crumbs.push({ name: cluster.canonical_type, path: `/guide/${slug(cluster.canonical_type)}` });
  }
  if (cluster.grain !== 'coarse' && cluster.canonical_brand) {
    crumbs.push({ name: cluster.canonical_brand, path: clusterPath({ typeSlug: p.typeSlug, brandSlug: p.brandSlug, sizeSlug: null, modelSlug: null, planeType: null }) });
  }
  if (cluster.grain === 'type-fine' && cluster.canonical_model && p.third) {
    crumbs.push({ name: cluster.canonical_model, path: clusterPath({ typeSlug: p.typeSlug, brandSlug: p.brandSlug, sizeSlug: null, modelSlug: p.third, planeType: null }) });
  }
  crumbs.push({ name: clusterPhraseSingular(cluster) + ' prices', path });

  return (
    <>
      <JsonLd data={webPageJsonLd({
        url, name: `${clusterPhraseSingular(cluster)} prices`, siteUrl: SITE_URL,
        description: `What used ${clusterPhrase(cluster)} sell for: recorded sales and current listings.`,
        dateModified: cluster.last_built_at,
      })} />
      <JsonLd data={clusterJsonLd(cluster, agg, url)} />
      {(cluster.sold_count ?? 0) >= SOLD_MIN_FOR_REFERENCE && (
        <JsonLd data={clusterDatasetJsonLd({
          siteUrl: SITE_URL, url, phrase: clusterPhrase(cluster), cluster, facts,
          confidence: confidenceFor(cluster.sold_count ?? 0, cluster.asking_count ?? 0).confidence,
        })} />
      )}
      <JsonLd data={breadcrumbJsonLd(crumbs, SITE_URL)} />
      <GuideView
        cluster={cluster} sold={sold} active={active} activeCount={agg.offer_count}
        related={related} sizes={sizes}
        models={models} types={types} points={points} facts={facts}
        note={noteFitsPage(note, cluster.canonical_type)} hub={hub} path={path}
      />
    </>
  );
}
