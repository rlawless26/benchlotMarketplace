import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd, webPageJsonLd, breadcrumbJsonLd } from '@/lib/jsonld';
import { SITE_URL } from '@/lib/site';
import {
  SOLD_MIN_FOR_REFERENCE, ASKING_MIN_FOR_REFERENCE, FRESH_DAYS, TYPE_LISTING_FLOOR,
} from '@/lib/price-guide';

/**
 * /guide/methodology: how the guide's figures are worked out, once.
 *
 * Until 2026-12-21 these explanations were repeated on the pages themselves:
 * "Dealer sales run above what the same tool fetches on eBay or in a forum"
 * sat on 934 of 1,013 pages and the dealer/marketplace paragraph on 711, so
 * the median page shared 94% of its sentences with other pages. The pages
 * now carry their own numbers and link here for what the numbers mean.
 *
 * Every threshold below is imported from the code that applies it. If a
 * sentence here states a number that is not one of those constants, check it
 * against lib/price-guide.ts and lib/api/prices.ts before changing either.
 */
const PATH = '/guide/methodology';
const TITLE = 'How the price guide works';
const DESCRIPTION =
  'How Benchlot records a sale, what the median and the "most sell for" range mean, what is left out of the figures, and why dealer, marketplace and asking prices differ.';

/** Sales needed for "High confidence"; mirrors HIGH_MIN in lib/api/prices.ts. */
const HIGH_CONFIDENCE_MIN = 20;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { title: `${TITLE} · Benchlot`, description: DESCRIPTION, url: PATH, type: 'article', images: ['/og-image.png'] },
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 py-6">
      <h2 className="font-display text-xl font-semibold text-spruce">{title}</h2>
      <div className="mt-2 space-y-3 text-spruce">{children}</div>
    </section>
  );
}

export default function MethodologyPage() {
  const floorPct = Math.round(TYPE_LISTING_FLOOR * 100);
  const crumbs = [{ name: 'Price guide', path: '/guide' }, { name: TITLE, path: PATH }];
  return (
    <article className="max-w-2xl">
      <JsonLd data={webPageJsonLd({ url: `${SITE_URL}${PATH}`, name: TITLE, description: DESCRIPTION, dateModified: null, siteUrl: SITE_URL })} />
      <JsonLd data={breadcrumbJsonLd(crumbs, SITE_URL)} />

      <nav className="mb-3 text-sm text-spruce-light">
        <Link href="/guide" className="hover:text-honey-dark">Price guide</Link>
        <span className="px-1.5">/</span>
        <span className="text-spruce">How it works</span>
      </nav>
      <h1 className="font-display text-4xl font-semibold text-spruce">{TITLE}</h1>
      <p className="mt-3 text-spruce-light">
        Every figure in the guide is counted from individual listings you can open. This page says how a listing
        becomes a recorded sale, what the figures mean, and where they are weak.
      </p>

      <div className="mt-6 divide-y divide-bone-dark border-y border-bone-dark">
        <Section id="sales" title="What counts as a sale">
          <p>
            Benchlot reads public listings from tool dealers, forum classifieds and marketplaces every night. A dealer
            or forum listing is recorded as sold when it is no longer offered: the item has left the dealer&rsquo;s
            site, or the classified thread has been closed or has dropped off the board. The price recorded is the
            sale price where the source publishes one and the last listed price where it does not.
          </p>
          <p>
            That means a recorded sale is sometimes a listing that was withdrawn, and a recorded price is sometimes
            the last asking price, not the money that changed hands. Forum threads are checked for a reply saying the
            item sold, and a listing that reappears is put back on sale and taken out of the sales. The older sales
            also draw on the Jim Bode Value Guide archive, which publishes prices without dates.
          </p>
        </Section>

        <Section id="figures" title="The median and the &ldquo;most sell for&rdquo; range">
          <p>
            The median is the middle recorded sale: half sold for more, half for less. It is used instead of an
            average because one exceptional example would pull an average a long way. &ldquo;Most sell for&rdquo; is
            the middle half of sales, from the 25th to the 75th percentile.
          </p>
          <p>
            A median is quoted from {SOLD_MIN_FOR_REFERENCE} recorded sales. Below that the page lists the sales and
            says there are too few to quote a figure. Pages are marked high confidence from {HIGH_CONFIDENCE_MIN}{' '}
            sales, medium from {SOLD_MIN_FOR_REFERENCE} to {HIGH_CONFIDENCE_MIN - 1}, and low below that. A page says
            so when nothing has sold in the last year.
          </p>
        </Section>

        <Section id="exclusions" title="What is left out">
          <p>
            Sets, pairs and lots are left out, because a set&rsquo;s price is not one tool&rsquo;s price. So are
            listings sold as parts, as-is or for restoration. When two sources carry the same sale (the same title at
            the same price) it is counted once. Each page states how many listings were left out of its own figures.
          </p>
          <p>
            Listings are sorted by maker and tool type by a language model reading the title, and it makes mistakes: a
            part can be filed as the tool it fits. If a sale on a page does not belong there, the{' '}
            <Link href="/faq" className="text-honey-dark hover:underline">contact address</Link> is the way to say so.
          </p>
        </Section>

        <Section id="venues" title="Why dealer, marketplace and forum prices differ">
          <p>
            These are different markets, not a contradiction. Dealers sell tools they have cleaned, checked and
            described, and price accordingly; their sales run above what the same tool fetches on eBay or in a forum.
            Marketplaces carry everything from collector-grade examples down to rough ones, and forum classifieds sit
            between the two. Where a page splits its figures by venue, compare within a row, not across the table.
          </p>
          <p>
            A page whose sales are mostly from dealers says so, because its median is a dealer price. Expect to pay
            less in a private sale and to get less if you are the one selling.
          </p>
        </Section>

        <Section id="asking" title="Why asking prices sit above sold prices">
          <p>
            Sellers post hopefully, and the listings that are priced too high are the ones that stay listed. The
            asking figures on a page therefore run above the sold figures; treat the sold figures as the signal. An
            asking median is shown from {ASKING_MIN_FOR_REFERENCE} listings.
          </p>
        </Section>

        <Section id="typical" title="What &ldquo;typical&rdquo; means on a for-sale list">
          <p>
            Each listing for sale is compared with the page&rsquo;s recorded sales. &ldquo;Typical&rdquo; means its
            asking price falls inside the middle half of sale prices. Outside that range the label gives a percentage
            under or over the median. Condition and completeness vary, so a listing well under typical is as likely to
            be missing a part as to be a bargain: open it and check.
          </p>
          <p>
            &ldquo;For sale now&rdquo; means the listing was seen at its source within the last {FRESH_DAYS} days. On
            a category page, listings priced under {floorPct}% of the category&rsquo;s median sale are left off the
            list, because at that price they are nearly always accessories or parts filed under the tool&rsquo;s name.
          </p>
        </Section>
      </div>

      <p className="mt-8 text-sm text-spruce-light">
        <Link href="/guide" className="text-honey-dark hover:underline">Price guide</Link>
        {' · '}
        <Link href="/faq" className="text-honey-dark hover:underline">Questions</Link>
        {' · '}
        <a href="/search" className="text-honey-dark hover:underline">All listings</a>
      </p>
    </article>
  );
}
