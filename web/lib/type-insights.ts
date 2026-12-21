import { money as fmt, SOLD_MIN_FOR_REFERENCE, type TypeBreakdown, type TypeFacts, type TypeMakerRow } from './price-guide';

// Interpolated percentiles arrive as floats (824.9999999); round to the cent
// first or the formatter prints "$825.00" beside "$100".
const money = (v: number | null) => (v === null ? null : fmt(Math.round(v * 100) / 100));

/** Beyond-quartile percentiles are withheld under this many sales, as in the API (lib/api/prices.ts). */
const WIDE_RANGE_MIN = 20;
/** A venue or a time bucket needs this many sales before its median is compared with another. */
const COMPARE_MIN = SOLD_MIN_FOR_REFERENCE;
/** Two medians closer than this are reported as "about the same", not as a difference. */
const SAME_WITHIN = 0.1;

const KIND_NOUN: Record<string, string> = {
  Dealer: 'dealer', Marketplace: 'marketplace', Forum: 'forum', Reddit: 'Reddit', Auction: 'auction',
};

const n = (v: number) => v.toLocaleString('en-US');
const sales = (v: number) => `${n(v)} ${v === 1 ? 'sale' : 'sales'}`;

/**
 * The paragraphs on /guide/{type} that belong to that type alone: how wide
 * the prices run, which makers sit at each end, how the venue moves the
 * price, and whether recent sales differ from older ones.
 *
 * Every sentence is computed from the same rows as the figures beside it and
 * is left out when the evidence for it is thin, so a page with 30 sales says
 * less than one with 3,000 instead of padding. Nothing here is written by a
 * model and nothing is generic advice: before 2026-12-21 the category pages
 * carried a median of 83 words of prose, almost all of it shared with every
 * other category page.
 */
export function typeInsights(
  pluralLower: string,
  facts: TypeFacts,
  makers: TypeMakerRow[],
  breakdown: TypeBreakdown,
): string[] {
  const out: string[] = [];
  if (facts.total < SOLD_MIN_FOR_REFERENCE || facts.p50 === null) return out;

  // 1. The spread.
  if (facts.total >= WIDE_RANGE_MIN && facts.p10 !== null && facts.p90 !== null && facts.p25 !== null && facts.p75 !== null) {
    const ratio = facts.p10 > 0 ? facts.p90 / facts.p10 : null;
    out.push(
      `Eight in ten used ${pluralLower} on record sold between ${money(facts.p10)} and ${money(facts.p90)}, ` +
      `and half between ${money(facts.p25)} and ${money(facts.p75)}.` +
      (ratio !== null && ratio >= 8
        ? ` The dear end is ${Math.round(ratio)} times the cheap end.`
        : '')
    );
  }

  // 2. Makers at each end, among those with a quotable median.
  const quoted = makers
    .filter((m) => m.sold_count >= SOLD_MIN_FOR_REFERENCE && m.sold_p50 !== null)
    .map((m) => ({ brand: m.canonical_brand, sold: m.sold_count, p50: Number(m.sold_p50) }))
    .filter((m) => Number.isFinite(m.p50) && m.p50 > 0);
  if (quoted.length >= 3) {
    const byPrice = [...quoted].sort((a, b) => b.p50 - a.p50);
    const top = byPrice[0];
    const bottom = byPrice[byPrice.length - 1];
    const bySold = [...quoted].sort((a, b) => b.sold - a.sold);
    // "The one that changes hands most" is only true when one maker leads.
    const most = bySold[0].sold > bySold[1].sold ? bySold[0] : null;
    let s = `Of the ${quoted.length} makers with eight or more sales, ${top.brand} is the dearest at a median of ${money(top.p50)} (${sales(top.sold)}) ` +
      `and ${bottom.brand} the cheapest at ${money(bottom.p50)} (${sales(bottom.sold)}).`;
    if (most && most.brand !== top.brand && most.brand !== bottom.brand) {
      s += ` ${most.brand} is the one that changes hands most, with ${sales(most.sold)} at a median of ${money(most.p50)}.`;
    } else if (most) {
      s += ` ${most.brand} is also the one that changes hands most.`;
    }
    out.push(s);
  } else if (quoted.length === 2) {
    const [a, b] = [...quoted].sort((x, y) => y.p50 - x.p50);
    out.push(`Two makers have eight or more sales: ${a.brand} at a median of ${money(a.p50)} (${sales(a.sold)}) and ${b.brand} at ${money(b.p50)} (${sales(b.sold)}).`);
  }

  // 3. Venue.
  const venues = breakdown.byKind.filter((k) => k.n >= COMPARE_MIN && KIND_NOUN[k.kind]);
  if (venues.length >= 2) {
    const sorted = [...venues].sort((a, b) => b.p50 - a.p50);
    const hi = sorted[0];
    const lo = sorted[sorted.length - 1];
    if (lo.p50 > 0 && (hi.p50 - lo.p50) / lo.p50 > SAME_WITHIN) {
      out.push(
        `Where it sold moves the price: the ${n(hi.n)} ${KIND_NOUN[hi.kind]} ${hi.n === 1 ? 'sale has' : 'sales have'} a median of ${money(hi.p50)}, ` +
        `against ${money(lo.p50)} for the ${n(lo.n)} ${KIND_NOUN[lo.kind]} ${lo.n === 1 ? 'sale' : 'sales'}.`
      );
    } else {
      out.push(
        `Where it sold makes little difference here: ${KIND_NOUN[hi.kind]} sales have a median of ${money(hi.p50)} (${n(hi.n)}) and ` +
        `${KIND_NOUN[lo.kind]} sales ${money(lo.p50)} (${n(lo.n)}).`
      );
    }
  } else if (breakdown.byKind.length === 1 && KIND_NOUN[breakdown.byKind[0].kind]) {
    out.push(`Every sale on record is a ${KIND_NOUN[breakdown.byKind[0].kind]} sale, so the figures describe that market and no other.`);
  }

  // 4. Recent against earlier.
  const { recent, earlier } = breakdown;
  if (recent.n >= COMPARE_MIN && earlier.n >= COMPARE_MIN && recent.p50 !== null && earlier.p50 !== null && earlier.p50 > 0) {
    const change = (recent.p50 - earlier.p50) / earlier.p50;
    const pct = Math.round(Math.abs(change) * 100);
    out.push(
      Math.abs(change) <= SAME_WITHIN
        ? `Prices have held: the ${sales(recent.n)} dated in the last twelve months have a median of ${money(recent.p50)}, against ${money(earlier.p50)} for the ${n(earlier.n)} dated before that.`
        : `The ${sales(recent.n)} dated in the last twelve months have a median of ${money(recent.p50)}, ${pct}% ${change > 0 ? 'above' : 'below'} the ${money(earlier.p50)} of the ${n(earlier.n)} dated before that (a different mix of makers, so a direction and not a rate).`
    );
  } else if (recent.n === 0 && earlier.n >= COMPARE_MIN) {
    out.push('None of the dated sales is from the last twelve months, so the figures are a record of past prices more than a guide to this year.');
  }

  return out;
}
