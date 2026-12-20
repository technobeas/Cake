# Atelier client

React and Vite front end for the multi-bakery cake platform.

## Run locally

```bash
npm install
npm run dev
```

The app expects the API at `/api/v1`, proxied to `http://127.0.0.1:4000` by
`vite.config.js`. Override the proxy target with `VITE_API_PROXY_TARGET`.

## Platform landing

`/` is the public Atelier product and onboarding page. It links to the demo
bakery, studio sign-in and the platform console. Unknown non-platform paths
still redirect to the active bakery.

## Tenants and URLs

Every customer-facing route is tenant-scoped under `/shop/:shopSlug`:

- `/shop/the-cake-atelier` — bakery home
- `/shop/the-cake-atelier/shop` — cake catalogue
- `/shop/the-cake-atelier/product/:slug`
- `/shop/the-cake-atelier/checkout`
- `/shop/the-cake-atelier/account`
- `/shop/the-cake-atelier/track`

The slug in the URL is authoritative. Internal links are rewritten through
`src/lib/tenant.js`, and the selected bakery is remembered for legacy links.
Carts, checkout drafts, customer sessions and remembered order lookups are
stored per bakery, so two tenants never share state in one browser.

The studio desk lives at `/admin`; `/admin/shop/:shopSlug` selects and opens a
bakery. The platform console lives at `/platform`.

## Storefront content

`/admin/storefront` manages the current bakery's announcement bar, home hero,
story page and gallery. The save writes `Shop.settings.storefront` and broadcasts
a catalogue change, so open storefront tabs refresh without a reload. A shop slug
that is missing or no longer live renders the unavailable screen and does not
mount the catalogue, cart or account surfaces.

## Free-tier resilience

The API sleeps on Render's free web-service plan, so the storefront treats the
public catalogue as a local-first document:

- The last successful shop payload, categories and products are saved per shop
  in `localStorage` (`src/storefront/lib/catalogCache.js`, 30-day cap).
- A returning visitor paints the saved bakery and menu immediately; the API is
  refreshed in the background and `ServerStatusBar` explains the cached mode
  without hiding the storefront.
- A first visit shows an interactive splash while `ServerWakeProvider` probes
  `/api/v1/health`. The catalog request itself also starts a sleeping server,
  and the health probe retries with backoff until the API answers.
- Browsing, product pages and editorial pages work from the snapshot. Checkout,
  account, order lookup and custom requests show a friendly waiting screen until
  the API is reachable, then unlock automatically.
- When the API wakes, the catalogue refreshes itself without a reload and the
  status strip disappears.
- The status strip labels the wait honestly. Until this browser has measured a
  wake it quotes Render's own guidance ("about a minute"); after that it shows
  the observed range, the number of wakes it is based on, and a live elapsed
  timer, with the full measurement in the tooltip. Wakes faster than 3 seconds
  are ignored so an always-on local API cannot skew the estimate
  (`src/lib/wakeEstimate.js`).

The same provider keeps a light heartbeat while the tab is visible. The static
site stays available even when the API is asleep, which is why the frontend is
deployed separately in `../render.yaml`. Admin screens, checkout, account pages
and requests still require the live API; they wait rather than queue writes
offline, and admin screens are never served from the public snapshot.

To measure a deployed service from a terminal, leave it idle for 15+ minutes and
run:

```bash
npm run measure:wake -- https://<api-service>.onrender.com
```

It polls `/api/v1/health` and prints the wake time (plus a median for repeated
runs). Use `--runs 3 --gap 900` to measure three genuine cold starts.

## Checks

```bash
npm run lint
npm run build
```

The service worker and installable app manifest are production-only; they are
registered by `src/components/PwaUpdater.jsx` when the app is not in Vite dev
mode.
