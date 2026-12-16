# Aurum & Ivory — Virtual Jewellery Showroom (Phase 2 · real jewellery)

An immersive jewellery e-commerce front end: a cinematic entry, a continuous
2.5D virtual boutique with camera moves between displays, a **Build Your Look
studio** built on nine real look photographs of the model, editorial
collections, bridal and story sections, a wishlist, saved looks, and a
front-end shopping bag that holds single pieces or complete looks.

All jewellery on the site is **real jewellery as photographed on the model**.
Nothing is drawn or composited onto her. Choosing a piece moves a camera to
that piece in the photo it was shot in. Product images are crops of the same
photographs. It is a styling reference, not a personal virtual try-on.
A separate **Preview model** mode shows one model with real jewellery cut out
of the photos placed on her (`scripts/build-preview.py`), so pieces from
different photos can be combined. Product names, prices, materials, sizes and
stock are demo values.

> **Aurum & Ivory** is a temporary brand name. Change it in
> `src/config/brand.ts` once the real business name is confirmed.

## Stack

React 19 + TypeScript · Vite · Tailwind CSS v4 · Three.js · React Three Fiber ·
React Three Drei · GSAP + ScrollTrigger · Framer Motion · Lucide React.
All open source; no paid services, external APIs or CDNs (fonts are bundled
through Fontsource).

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Type-check and production build into `dist/` |
| `npm run preview` | Serve the production build on port 4173 |
| `npm run typecheck` | TypeScript project check |
| `npm run lint` | oxlint |
| `npm run check` | typecheck + lint + build |
| `npm run assets` | Regenerate all placeholder artwork and `src/data/products.json` |
| `npm run test` | Unit tests (Vitest): selection engine, bag, recommendations, data validation |
| `npm run test:e2e` | Playwright journeys on desktop, tablet and phone (builds must exist) |
| `npx playwright test -c playwright.dev.config.ts` | Placement-tool test against the dev server |
| `node scripts/record-demo.mjs` | Re-record the demo video (preview server running) |

Playwright uses its own Chromium (`npx playwright install chromium`), or a
local Chrome via `PW_CHROME_PATH=/usr/bin/google-chrome npm run test:e2e`.
Screenshots are written to `screenshots/`.

Useful URL switches while reviewing:

- `?intro` — always play the entry animation (normally once per browser session)
- `?nowebgl` — simulate a device without WebGL (3D view falls back)
- `?force3d` — allow the 3D view on devices detected as low-power
- `?placement` — **development only** (`npm run dev`): mark where each piece sits in its look photo
- `?skipintro` — skip the entry animation

## Project structure

```
src/
  animations/   GSAP setup, scoped timeline hook, scroll effects, Framer variants
  components/   Header, Intro, BagDrawer, FlyToBag, ProductCard, ProductDetail, Footer
    sections/   Collections, Signature, Bridal, NewArrivals, OurStory
  config/       brand.ts — name, logo, tagline, colours, contact, social, currency
  data/         products.json (generated) + catalog helpers
  hooks/        media queries, reduced motion, device/WebGL detection
  layouts/      MainLayout
  pages/        HomePage
  showroom/     2.5D stage, displays, camera maths, category nav, product panel, mobile rail
  studio/       Build Your Look: ModelStage (photo + camera + hotspots), rail, collection bar, look summary
  placement/    looks.json (look photos and each piece's box in them) + live store
  devtools/     PlacementTool (development only)
  state/        Bag + wishlist (context), look/camera/saved looks (Zustand), selection engine
  styles/       Tailwind theme and component classes
  three/        RingViewer (lazy-loaded R3F scene)
  types/        Shared types
  utils/        INR formatting, asset paths, safe storage
public/
  images/looks/      the nine look photographs (+ medium, thumbnail and blurred copies)
  images/products/   crops of each piece from its look photo: close-up, small, detail, round cameo
  images/showroom/   wall, floor, foreground, cabinet, pedestal, counter (illustrated room)
  images/editorial/  collection covers, signature, bridal and story crops of the photographs
  models/            place compressed .glb files here (optional)
photos/         source look photographs (p1–p9.jpg) used by the asset script
scripts/        catalogue (with piece boxes) + asset generator
tests/          Playwright end-to-end tests
```

## Photographs and content

- **Look photos** — `photos/p1.jpg … p9.jpg` are the business's photographs of
  the model (permission confirmed by the owner). `scripts/catalog.mjs` lists
  each look and, for every product, the photo it is in (`look`) and its box
  (`box: [x0, y0, x1, y1]` as fractions of the photo). `npm run assets` crops
  all product and editorial images from these and writes the data files.
- **Adding a piece** — add a product entry with its `look` and `box`, run
  `npm run assets`. Use `/?placement` in dev to fine-tune boxes visually.
- **Adding a look** — add the photo to `photos/`, a `looks` entry, and products
  for the pieces in it. Same face, front-facing, good light works best.
- **Studio product photography** — when packshots exist, point `images[0]` /
  `thumb` at them; the on-model view keeps using the look photo.
- **Showroom room** — the architecture (walls, cabinets, counter) is an
  original illustration; the jewellery and model in it are real photographs.
- **3D** — no product uses the procedural 3D ring any more, because every piece
  is now a real photograph. `three/RingViewer.tsx` stays ready for real GLB
  scans: set `model3d` on a product to offer it in the Signature section.

## Data shape (ready for a backend)

```ts
{ id, name, category, description, price, currency: 'INR',
  images: string[], thumb, cutout, stock: 'in_stock'|'low_stock'|'made_to_order'|'out_of_stock',
  featured, newArrival, modelImage?, model3d?, metal, stone,
  look /* look photo id */, box: { x, y, w, h } /* fractions of that photo */, ... }
```

Swap `src/data/catalog.ts` for API calls (Supabase, etc.) in a later phase without
touching components.

## Scope

Not included by design: backend, database, authentication, admin, payments,
order processing, camera-based try-on, face or body tracking, chatbot.
Checkout is shown as a future-phase feature.

See `DEPLOYMENT.md` for free hosting, `docs/ARCHITECTURE.md` for state, the
selection engine and the look-photo system, and `docs/PHASE1_REPORT.md`,
`docs/PHASE2_REPORT.md` and `docs/REAL_JEWELLERY_UPDATE.md` for implementation and validation.
