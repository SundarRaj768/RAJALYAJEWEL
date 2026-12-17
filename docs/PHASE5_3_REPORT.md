# Phase 5.3 — Try-On Assets in the admin, readiness and usage

Done 17 December 2026.

## Admin › Try-On Assets (owner and product managers edit; other staff can view)

- **Readiness** per kind (earrings, necklaces, rings, bracelets, bangles): how many pieces are ready out of all pieces of
  that kind. Each piece shows *Ready*, *Ready (brand photo)* (the Placement Studio cut-out), *Draft* or *No try-on image*.
- **Editor**: upload a transparent PNG/WebP (≤ 5 MB, into the existing media library; corners are checked and a warning
  appears if the background was not removed), choose the kind, place it with size / left-right / up-down / rotate
  sliders on a live preview of the brand model, save as draft or publish, remove. Pieces with a brand-photo cut-out can be
  "customised" (starts from that placement). Sizes stay relative to the face or hand.
- **Usage (last 30 days)**: opened try-on, live camera started, photos used, pieces tried on, added to bag from try-on;
  "tried" and "added" per piece in the table.

## Database (Supabase, live)

- `tryon_assets`: one row per piece and kind; the public sees only **published** rows of pieces that are on sale; only
  the owner and product managers can write; values range-checked; image addresses must be Supabase storage or bundled.
- `tryon_usage_daily`: **anonymous daily totals** (day, piece, mode, event, count). No people, devices, photos,
  landmarks or IP addresses. Written only through `count_tryon`, which ignores anything not on its fixed list.
  Read by staff only. The site skips counting when the browser sends "Do Not Track".
- Public functions are now 9 (adds `count_tryon`); every table still has row level security.

## On the site

Published assets load once in the background and replace the brand-photo cut-out for the same piece and kind; the
"Virtual Try-On" buttons appear automatically for newly published pieces.

## Tests

Database 4 new (roles, published-only visibility, value checks, counters ignore unknown values, overview staff-only).
Browser: the owner sees usage and readiness, adds a ring that had no image, publishes it, and the shopper gets the
try-on button and the ring in try-on.
