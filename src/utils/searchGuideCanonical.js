/**
 * Search queries whose results page should point at a price-guide page as
 * its canonical, because the guide carries the same listings plus the sold
 * prices. Drum sanders only, as a test (2026-12-12): Google was ranking
 * /search?q=drum sander for "drum sander for sale" and the guide not at all.
 *
 * The root vercel.json sends the same canonical as a `Link` header for the
 * same queries and drops the /search noindex for them. Keep the two in step:
 * a canonical on a noindex page is a mixed signal.
 */
const GUIDE_FOR_QUERY = {
  'drum sander': '/guide/drum-sander',
  'drum sanders': '/guide/drum-sander',
};

/**
 * @param {string} query The raw search box value.
 * @returns {string|undefined} Absolute guide URL, or undefined when the query has no guide.
 */
export function guideCanonicalForQuery(query) {
  const key = String(query || '').trim().toLowerCase().replace(/[\s+]+/g, ' ');
  const path = GUIDE_FOR_QUERY[key];
  return path ? `https://benchlot.com${path}` : undefined;
}

export default guideCanonicalForQuery;
