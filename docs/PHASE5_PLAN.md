# Phase 5 plan — Virtual Try-On, Smart Stylist, visual discovery

Spec: "Phase 5 – AI-Powered Jewellery Experience, Smart Stylist & Virtual Try-On". Everything runs in the shopper's
browser (MediaPipe Tasks Vision, WebAssembly, Canvas). No paid AI APIs, no GPU servers, no face recognition, no photos or
camera frames uploaded or stored.

## Assessment (17 Dec 2026)

- Phases 1–4 verified: unit 51, database 122, browser 142 tests passing; live on Cloudflare + Supabase.
- Reusable: the preview-model engine (`src/placement/preview.ts`) already has **real transparent cut-outs** for 7 earrings,
  6 necklaces, 1 bracelet and 1 ring, placed on the brand model by the Placement Studio (published placements in Supabase).
  These become the first try-on assets; their placement on the brand model gives each piece's default size relative to a face.
- Parked groundwork: `src/tryon/engine` (model loader with GPU→CPU fallback, camera controller, One-Euro smoothing) and
  `scripts/prepare-ai-assets.mjs` (official WASM + models with pinned hashes).
- Licences: MediaPipe Tasks Vision and the face, hand and pose landmarker models are Apache 2.0 (commercial use allowed).

## Steps

| Step | What | Status |
|---|---|---|
| 5.1 | Try-on engine shared by brand model, photo and live camera; **earrings** production-ready; entry points; privacy notice; capture, share, add to bag | **Done** (PHASE5_1_REPORT.md) |
| 5.2 | Necklaces (face + pose), rings, bracelets, bangles (hands); several pieces at once; selected-items panel and "add all" | **Done** (PHASE5_2_REPORT.md) |
| 5.3 | Admin: Try-On Assets, readiness dashboard, anonymous usage counts; database tables + RLS | **Done** (PHASE5_3_REPORT.md) |
| 5.4 | Smart Stylist (rule-based, explained), outfit colour analysis, matching engine, admin Stylist Configuration | Not wanted (owner, 17 Dec 2026) |
| 5.5 | Visual search (labelled as similarity), interactive product viewer (zoom, pan, full screen), saved looks with styling | Not wanted (owner, 17 Dec 2026) |
| 5.6 | Performance on modest phones, quality gates, report | Not wanted (owner, 17 Dec 2026) |

Phase 5 closed by the owner after 5.3. Known open item from 5.1: live tracking runs on the page's main thread
(about 7 tracked frames a second on a 2-core test machine without GPU); a Web Worker would help weaker phones.

## Rules carried through every step

- Camera starts only after the shopper presses Start and reads a short privacy notice; all tracks stop on leave; processing
  pauses when the tab is hidden. Photo fallback always available.
- Photos are processed locally; nothing is uploaded unless a later feature asks for explicit consent.
- No face recognition, no identity matching, no stored landmarks, no changes to the person's face or skin.
- Jewellery is hidden or faded when tracking is unsure; manual adjustment is always possible.
- Sizes are a visual preview only — no claims of real fit or measurements.
- Products without a try-on asset stay fully purchasable; no unrelated overlays.
- Checkout and the bag never depend on the AI engine; models load only inside try-on.
