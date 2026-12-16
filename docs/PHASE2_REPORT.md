# Phase 2 — Implementation and validation report

**Project:** Interactive jewellery experience & virtual model showcase (temporary brand: Aurum & Ivory)
**Date:** 16 December 2026
**Status:** Built and tested locally on a private preview. Not deployed publicly. Not production-ready until real jewellery overlay photographs replace the demonstration overlays (see section 5).

## 1. Starting point

Phase 1 was inspected, built and its Playwright suite run before changes. Fixes made while extending it:
model photo retouched (her own choker and earrings removed so catalogue pieces can be shown),
Phase 1 favourites became the wishlist, the bag became able to hold complete looks while still
reading Phase 1 bag data, and below-the-fold sections now load on first interaction to protect
first-screen speed. The intro, showroom, palette and typography are unchanged.

## 2. What was built

| Spec | Delivered |
| --- | --- |
| 4 · Three-area showroom | New **Build Your Look studio** (`#studio`): left collections + horizontal product strip (mouse, prev/next, horizontal scroll, touch swipe, ← → keys), centre model, right product panel (name, collection, code, INR price and original price, material, colour, dimensions, availability, description, quantity, Add to Bag, wishlist, View Details) animated on change. The showroom's centre-arch model wears the same look. |
| 5 · Selection engine | Independent slots: necklace, earrings, left-wrist bangles, right-wrist bangles, bracelet, ring (+ maang tikka). Pieces stack; individual removal and reset. Sets cannot be left half-worn. |
| 6 · Placement system | `placements.json` with normalized x/y/w/h, scale, rotation, z-order, visibility, pose and foreground masks, kept apart from UI. Reusable `JewelleryLayer`. Independent left/right earring layers. Bangles, bracelet and ring use a dedicated hand pose. |
| 7 · Camera transitions | GSAP camera per category: necklace → neck/chest, earrings → face, bangles/bracelets → wrists, rings → hand close-up, bridal → full model. Interruptible (`overwrite: 'auto'`), cross-faded poses, user zoom +/−/reset. |
| 8 · Switching animation | Selected tile highlighted, previous layer fades out, new layer fades/scales in, info panel and look summary update, other pieces untouched. No sparkles or loaders. |
| 9 · Build Your Look | Per-slot list, individual prices, combined total, remove item, reset, add complete look to bag, save look locally. |
| 10 · Recommendations | Deterministic scoring (set, collection, metal, stone, style, occasion, price). Complete the Look (studio), Perfect Pairings, Similar Designs, Bridal Matching Sets (detail), Recommended for You (wishlist). |
| 11 · Product detail | Specs table, care instructions, stock quantity, original price, multi-angle gallery (studio, on velvet, on model) with zoom, matching accessories, Add to Bag, wishlist, Preview on Model. 360° only for the one item with a 3D model (Phase 1 ring viewer). |
| 12 · Assets | Structured folders, product data acts as the asset manifest (`images`, `cutout`, `overlay`, `poses`, `model3d`), fallback image for missing pictures, missing overlays hidden with a message. |
| 13 · Data | 28 products with SKU, collection, material, colour, style, occasion, original price, stock quantity, dimensions, care, matching IDs, slots, overlay, poses; Phase 1 fields kept. TypeScript interfaces + `validateProducts()` (dev warning + unit test). |
| 14 · Wishlist & saved looks | Wishlist drawer (remove, move to bag, recommendations). Saved looks: save, rename, restore, delete. Both persisted; corrupt data ignored safely. |
| 15 · Bag | Single pieces and complete looks, quantities, removal, thumbnails, item prices, subtotal, empty state, duplicate handling (same look raises quantity), persistence, one shared state. Checkout still Phase 3. |
| 16 · Placement tool | `?placement` in `npm run dev`: drag, sliders (x, y, width, height, scale, rotation, layer order), pose, visibility, live preview, reset, export JSON (download + text), import with validation. Not in production builds (verified: no tool code in `dist/`). |
| 17 · Mobile | Model-first layout, bottom category bar, swipeable carousel, collapsible product info, floating bag button, wishlist access, look summary, zoom buttons. Selecting a piece does not scroll the page (tested). |
| 18 · Performance | Lazy sections and 3D, preloading of neighbouring overlays, memoised layers, WebP everywhere, GSAP tweens cleaned up and overwritten, reduced-motion support, WebGL fallback. |
| 19 · State | Separate domains (see `docs/ARCHITECTURE.md`); Zustand for look/camera/saved looks/placements, existing context for bag and wishlist. |

## 3. Validation results

| Check | Result |
| --- | --- |
| TypeScript (`tsc -b`) | Pass |
| Lint | oxlint (ESLint-compatible rule set, already the project's linter): 0 warnings. ESLint itself was not added, to avoid a second linter. |
| Unit tests (Vitest) | 17 passed — selection engine, bag reducer, recommendations, product + placement validation |
| Playwright, production build | 57 passed, 12 skipped (desktop-only or phone-only checks on other devices) across desktop 1440×900, tablet 820×1180, phone Pixel 7 |
| Playwright, dev server | Placement tool test passed (edit, drag, export valid JSON, reject invalid import, accept exported file) |
| Production build | Pass. Main JS 200 KB gzip; studio and lower sections, 3D viewer and dev tool are separate chunks |
| Console | No errors in any journey |

Spec 21 coverage: Phase 1 journeys (1) · intro (2) · gallery updates (3) · necklace on model (4) · independent earrings (5) · selections preserved (6) · camera focus by data attributes (7) · alignment at 1440/1024/390 px within 1% (8) · look total (9) · wishlist after refresh (10) · saved look restore (11) · bag totals incl. looks (12) · missing assets (13) · phone gestures/navigation (14) · reduced motion (15) · WebGL fallback (16) · rapid switching (17) · placement export (18).

Lighthouse (local build): desktop performance 95, accessibility 100, best practices 100, SEO 100.
Mobile (simulated slow 4G, 4× CPU) performance 73, others 100. The mobile 90 target is still not met;
the main cost is React + Framer Motion + GSAP start-up on a throttled CPU.

Screen recording: `screenshots/phase2-demo.mp4` (53 s): intro, showroom, see on model, building a
five-piece look, both-wrist bangles, ring close-up, saving the look, adding it to the bag, saved looks, product detail on model.

## 4. Known limitations

- **Overlays are illustrations on a real photograph.** They show how the engine works; they are
  not photo-real and must not be presented as an accurate try-on. All model views carry
  "styling preview · not a virtual try-on".
- **Hand pose is a demonstration illustration** (the supplied photo shows no hands). It is
  labelled in the interface.
- **Hair occlusion** exists only where her hair crosses the right side of the neck.
- **Model photo** was retouched automatically (choker and earrings removed, background cut out);
  edges are softer than a studio cut-out.
- **Product variants** (ring size, length) are not modelled; the data has room for them.
- Tested in Chrome with device emulation, not on physical iPhones/Android phones or Safari.

## 5. Assets needed before launch

1. **Model photographs** in the same emerald saree, plain background, even studio light:
   a front portrait (current pose), and a hands/wrists close-up in the same outfit.
   Optionally a foreground mask for any hair crossing the neck or ears.
2. **Transparent overlay images per piece**, photographed straight-on at the angle they sit on
   the model: necklaces flat, each earring separately, bangles/bracelets as a front arc,
   rings on a finger-width form. PNG/WebP with transparency, ~1500 px.
3. Studio product photos (front, angle, detail) to replace the illustrations.
4. Written permission from the model, kept on file.

Then align each overlay with the placement tool and commit the exported `placements.json`.

## 6. Deliverables

Enhanced showroom and studio · consistent model · placement engine · independent selection ·
camera transitions · Build Your Look · recommendations · product detail · wishlist · saved looks ·
enhanced bag · developer placement tool · desktop and mobile layouts · README and
`docs/ARCHITECTURE.md` · screenshots in `screenshots/` · `screenshots/phase2-demo.mp4` · this report.
