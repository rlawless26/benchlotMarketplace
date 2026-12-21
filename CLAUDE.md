# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project
Benchlot — An aggregator / search engine for used woodworking tools (hand tools and power tools). Indexes public listings from dealers, forum classifieds, and auction houses; clicks through to the source to transact. The pre-pivot marketplace code is preserved in-tree (legacy routes gated behind `MarketplaceRoute`) but anonymous visitors always land on the aggregator.

## Build/Test Commands
- `npm start` - Start the React development server
- `npm test` - Run tests (Jest with React Testing Library)
- `npm run build` - Build production version
- `npm run build:staging` - Build for staging environment
- `npm test -- --testNamePattern="specific test name"` - Run a single test
- `cd functions && npm run serve` - Start Firebase functions emulator

## Code Style Guidelines
- **Imports**: Group imports by type (React, third-party, local) with line breaks between groups
- **Components**: Use functional components with hooks
- **Naming**: PascalCase for components, camelCase for variables/functions
- **File Structure**: Keep components, hooks, and utilities in their respective folders
- **Error Handling**: Use try/catch with detailed console.error for debugging
- **Documentation**: Use JSDoc for functions, especially in model files
- **Firebase**: Abstract Firebase operations into model files and custom hooks
- **Styling**: Use Tailwind CSS with Benchlot design system (see tailwind.config.js)
- **Context**: Use React Context for app-wide state management

## Brand
**One brand: Benchlot.** The Benchfind split was unwound on 2026-08-29 — its
components, pages, assets, design handoff and host-branching are deleted, and
benchfind.com 301s to benchlot.com via `vercel.json`. There is no
`getHostBrand()` any more; do not reintroduce host-conditional branding.

## Design System
- **Fonts**: Petrona (display/headings), Outfit (body/UI)
- **Colors**: Spruce (#1a3030), Bone (#f2f0eb), Honey (#d4aa60), Dark Teal (#0c1c1e)
- **Rules**: Never pure white backgrounds (use Bone). Never pure black text (use Dark Teal). Prices always in Honey. Button text on Honey is always Dark Teal.
- **Firebase project ID**: `benchlot-6d64e` (do not rename — this is the Google Cloud project identifier)

## Architecture — current state (updated 2026-08-29)

The aggregator has moved off Firestore. A session that assumes otherwise will
be wrong about where the data is, what writes it, and why things cost money.

**Data lives in Neon Postgres.** `migration/` holds the tooling (`export.js` →
`load.js` → `validate.js`, `schema/00*.sql`) and its README is the runbook.
Ingest is fully cut over as of 2026-08-29 — **nothing writes listings to
Firestore any more**, so treat the `externalListings` collection as a frozen
archive, not a second source of truth. Use the **unpooled** connection for
loads, DDL and long jobs; the app uses the pooled one.

**`functions/ingest/SCHEMA.md` is stale.** Live documents also carry
`plane_type_number`, `normalizer_model`, `normalized_at` and `excluded_reason`,
and two of the four composite indexes it documents were never deployed. Trust
the database over that file.

**Deploy topology — two Vercel projects, one repo.** `benchlot-marketplace`
builds the CRA app from the repo root (root `.vercelignore` excludes `web/`,
`migration/`, `functions/`). `benchlot-web` builds `web/` via Root Directory
`web`. Both deploy from `main` on push as of 2026-09-01 — before that
`benchlot-web` had NO git connection and shipped only via a manual
`cd web && vercel --prod`, so committed `web/` changes could sit undeployed
indefinitely. Firebase Functions deploy separately via the Firebase CLI.

**`web/` is a Next.js app serving https://benchlot.com/guide** — ~465
prerendered price-guide pages — via a rewrite from the `benchlot-marketplace`
project (see the root `vercel.json`). `/_next/*` MUST stay proxied or the pages
render unstyled. The CRA app still serves everything else on benchlot.com, and
still returns "You need to enable JavaScript" to crawlers on every other route.

**Ingest runs on GitHub Actions, not Cloud Functions.**
`.github/workflows/ingest.yml` runs daily at 03:00 UTC and picks sources from a
weekday map (Mon ebay+jimbode+valueguide, Tue hyperkitten+thebestthings, Wed
ebay+rouillard, Thu oldtools+woodnet, Fri ebay, Sat vintagevials+sawmillcreek).
It calls `functions/worker/run.js`, then the normalizer, then
`rebuild_price_stats()`.

Two sources are out of the map: `fbmarketplace` (Bright Data cost) and `reddit`
(Reddit 403s unauthenticated JSON for any user-agent as of 2026-09-01, so the
scraper's `public` mode is dead; OAuth needs three credentials the project does
not have). Neither is a brand-rationale pause.

Writes go through a backend-switchable store (`functions/ingest/store/`,
selected by `BENCHLOT_STORE`, **default `postgres`** since the cutover). All 12
scrapers import `ingest/externalListings.js`, a one-line re-export.

The workflow needs four repo secrets: `DATABASE_URL_UNPOOLED`, `EBAY_APP_ID`,
`EBAY_CERT_ID`, `ANTHROPIC_API_KEY`. Reddit needs none — `REDDIT_AUTH_MODE` is
pinned to `public` in the workflow, and public mode reads www.reddit.com
unauthenticated. Leaving it unset would fall back to `oauth`, which hard-fails
without credentials.

**The normalizer owns `canonical_*`, `era_estimate` and `plane_type_number`.**
Scrapers emit them as null on every run; a store must never let that reach an
existing row. Doing so re-fired the Firestore trigger and re-billed every
listing on every scrape — the actual cause of both the Anthropic spend and
~31k rows with a null `canonical_type`. Guard normalization on `normalized_at`,
never on `canonical_brand` (an unbranded tool legitimately has none).

**Price stats are computed in SQL** — `SELECT * FROM rebuild_price_stats()`,
~5s over ~168k rows. The ingest workflow runs it after each scrape. It replaces
`functions/pricestats/build.js`, whose statistics were sound but which tested
the parts filter against `condition_raw` only (dead on eBay), never excluded
multi-item lots, and never pruned stale clusters.

**Comp eligibility is one place: `bl_is_lot()` and `bl_is_junk()`** (schema/009,
2026-09-22). `rebuild_price_stats()` and every guide-page query (`web/lib/price-guide.ts`,
`ELIGIBLE`) call the same two functions, so the page can never show a row the
numbers above it excluded. The rebuild also collapses identical (title, price)
sold rows — jimbode and jimbode_valueguide carry the same sales. When
eligibility needs to change, change the SQL function and re-apply 009 then 006;
do not add a regex to either side alone. Roughly 10% of sold titles are sets,
pairs or lots.

**One maker, one spelling: `brand_aliases`** (schema/010, 2026-09-22). 266
reviewed alias rows fold the normalizer's spelling variants into 164 canonical
brands; `apply_brand_aliases()` rewrites listings, merges `brand_notes` and
normalises sizes ("16oz" → "16 oz"), and the ingest workflow runs it nightly
before the stats rebuild. The guide app 301s a retired brand or size slug to
the canonical page. Add a pair by inserting a row and re-running the function;
`functions/normalize/brand-alias-candidates.js` regenerates the review list.
Never merge an ambiguous short form (Buck, Bailey, Ward, Davis Bros.).

**Guide URLs and what gets indexed** (2026-09-22):
`/guide/{type}/{brand}` (coarse), `/{size}` (fine), `/{model}` (model-fine,
e.g. `/guide/bench-plane/stanley/no-4`), `/{model}/type-N` (type-fine). The
third segment is shared by sizes and models; `getCluster()` tries the model key
first, and the stats rebuild drops model-shaped sizes and size-shaped models so
they cannot collide. `getCluster()` is filtered by `PUBLISHABLE` (8 sales or 10
asks), so unpublishable keys 404 — before this, every key rendered. Pages with
fewer than **25** sales (`INDEX_MIN_SOLD`, raised from 8 on 2026-12-21) are
`noindex, follow` and absent from the sitemap (`INDEXABLE`); they stay live for
the for-sale list and the alert form. Quoting a median is a separate, lower
bar: `SOLD_MIN_FOR_REFERENCE` = 8, `isQuotable()`. Do not merge the two.

**Google demoted the whole site on 2026-12-13** (every page down 30–40
positions in one day, during the December 2026 core update; no manual action,
nothing technical — see the `project_google_demotion_2026-12` memory). The
response, 2026-12-21: the sitemap went from 1,013 URLs to ~366; every
`/guide/{type}` page gained a for-sale list, data-computed prose
(`web/lib/type-insights.ts`, no model-written text), the sales distribution
and a recorded-sales table; and the explanations repeated on ~900 pages moved
to `/guide/methodology`, which imports its thresholds from the code. When
adding copy to a guide template, put anything that would read the same on
every page on the methodology page and link to it.

**Guide-page prose comes from two places.** The "About" paragraph's evidence
sentence is computed per page. The maker paragraph above it is model-written
(`functions/normalize/brand-notes.js`, Claude Opus 5, self-graded confidence)
and lives in `brand_notes`; it renders only when `published`. Unpublish a wrong
one with `UPDATE brand_notes SET published = false WHERE canonical_brand = '…'`.

Note the Firestore `priceStats` collection is now **frozen**: its nightly
builder was removed with the other Cloud Functions. Nothing user-facing reads
it (the CRA chip is behind `PRICE_GUIDE_ENABLED`, off), but the scan-results
email's "Benchlot index" line still does — point that at Postgres before
turning any of it back on.

**Goal events and experiments (2026-09-22).** Two product goals, one event
name each, fired identically from both apps so PostHog experiments can share a
goal: `listing_clicked_out` (every outbound link to a source listing; property
`listing_status` is `active` or `sold`, `surface` names the UI) and
`alert_confirmed` (fired SERVER-SIDE from the confirm page against the
browser's PostHog `distinct_id`, which the alert POST sends as `attribution`
and `createAlert` stores in the legacy `alerts.filters` jsonb — no DDL needed).
`alert_submitted` (client) and `alert_requested` (server, carries the true
created/resent status) are leading indicators. PostHog Actions "Listing
click-out", "Alert confirmed", "Alert submitted" wrap these. Helpers:
`src/utils/analytics.js` and `web/lib/analytics.ts`; server capture is
`web/lib/posthog-server.ts` (same public key, short-lived client per call).
Flags are read client-side (`getVariant`) so guide pages stay prerendered; the
first one is `guide-alert-placement` (`web/components/GuideAlert.tsx`). At
~150 visitors/month nothing reaches significance — judge variants by replays
and the Bayesian readout, and keep swings structural, not copy tweaks.

**ToolScan runs on `web/`, not Firebase (2026-09-29).** `POST /api/toolscan`
(`web/lib/toolscan.ts`) calls the Anthropic SDK with the v5 prompt in
`web/lib/toolscan-prompt.js` (the only copy; the eval scripts require it from
there), writes `tool_scans`, and stores photos in the private Vercel Blob store
`benchlot-scans` (`image_store = 'blob'`, path in `image_paths`; older rows
still point at Firebase Storage). Corrections go to `scan_feedback`; every
email capture outside alerts (scan gate, digest footer, waitlist page,
category card) goes to `leads` via `/api/leads`. The CRA reaches all of it
same-origin through root `vercel.json` rewrites. Photos are downscaled in the
browser (`src/utils/downscaleImage.js`) because Vercel caps request bodies at
4.5 MB. The scan page is anonymous; nothing on it touches Firebase.

**Firebase is now only Stripe, the frozen marketplace and the unshipped
`/check` endpoints.** The `api` Cloud Function deploys manually
(`firebase deploy --only functions --force --project prod`); nothing
user-facing on the aggregator depends on it.

**Alerts require no account** — email + double opt-in + signed links. See the
`project_alerts_no_auth` memory before changing any of it; several properties
that look like over-engineering are load-bearing.

### Costs worth knowing
- Normalization is **~$0.002/title**, not the $0.0002 an old code comment
  claims: the system prompt is ~8,800 cached tokens.
- Do **not** backfill `canonical_*` from `heuristic_*`. It was tried and
  reverted: ~20–40% precision (it maps Lie-Nielsen tools to Stanley and calls
  chip breakers bench planes). Audit precision before believing a coverage win.
