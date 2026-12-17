# Phase 5.1 — Virtual Try-On engine and earrings

Done 17 December 2026.

## What shoppers get

- **Virtual Try-On** (`#/try-on`) with three modes: **Brand model** (no AI needed: her calibrated anchors), **Your photo**
  (face found on the device) and **Live camera** (front camera preferred, switchable).
- **Earrings** are production-ready: both ears, mirrored pair, sized from the face height (the most turn-proof measure),
  the far ear fades out when the head turns, earrings hang straight whatever the tilt, smoothing between frames
  (One-Euro), and jewellery fades away when tracking is unsure instead of floating.
- Adjust: drag, pinch, up/down/in/out, size, rotate, undo/redo, reset; "show without jewellery" for before/after.
- Save picture (local PNG with the brand name, the pieces and total), Share (the phone's share sheet), Save look
  (existing saved looks), Add to bag (prices and stock checked again at checkout).
- Entry points: homepage section, showroom piece panel, product page, catalogue cards, Build Your Look, the bag.
  The button appears only for pieces with a real try-on cut-out; others say so and stay purchasable.

## Assets

The first assets are the Placement Studio's transparent cut-outs: 7 earrings today. Each one's placement on the brand
model (measured once with the face landmarker: face height 387.5 px, earlobe, neck) gives its default size and offset,
so the same piece looks the right size on any face. Necklaces, rings and bracelets have cut-outs too and arrive in 5.2.

## Privacy

- Camera starts only after the shopper presses Start and reads a short notice; a "Camera on · nothing is recorded"
  badge shows while it runs; every track stops on Stop, mode change or close; tracking pauses when the tab is hidden.
- Photos: JPEG/PNG/WebP up to 15 MB, orientation corrected and shrunk on the device; never uploaded.
- No face recognition, no stored landmarks, no changes to the face.
- MediaPipe's web library normally reports usage counts to Google every minute; those requests are answered locally
  and never sent (and the Content-Security-Policy would block them). The browser tests fail if any request leaves the site.

## Technology and licences

MediaPipe Tasks Vision 0.10 (npm `@mediapipe/tasks-vision`), Face Landmarker (float16), WebAssembly with GPU delegate
and CPU fallback. Library and models: Apache License 2.0 (commercial use allowed). The models and WASM are served from
this website: `scripts/prepare-ai-assets.mjs` runs in every build, copies the WASM from npm and downloads the models
from Google's official model storage, checking pinned SHA-256 hashes. Nothing loads during normal browsing — only
when try-on opens (separate bundle).

## Measured speed

In this test environment (2 CPU cores, no GPU, so the CPU fallback): face tracking ~104 ms per frame (~7 tracked
frames per second); with 4× CPU slowdown ~165 ms. Phones with a GPU run the GPU delegate and are typically much faster.
The video repaints every frame and tracking runs on the frames the device has time for. Moving tracking into a Web
Worker for weaker phones is planned in 5.6.

## Tests

Unit 9 new (anchors, layout, brand calibration reproduces the Placement Studio exactly, fading). Browser: brand model
flow, piece without asset, photo with the real face model, live camera with a fake camera (asks first, shows the
badge, tracks, turns off on close), all under the CSP, with no outside requests.
