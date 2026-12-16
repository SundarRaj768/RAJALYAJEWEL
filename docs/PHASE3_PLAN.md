# Phase 3 — assessment and migration plan

## Decisions with the owner (16 Dec 2026)

- **No Supabase project yet → build with a demo mode.** Everything is written
  for Supabase (SQL migrations, RLS, Supabase Auth, Storage, supabase-js), and
  tested here against a local PostgreSQL 16 with a Supabase-compatible `auth`
  shim. Until a project is connected, the site and admin run on a demo data
  store in the browser (clearly labelled), seeded from the current catalogue.
- **Delivered in two parts.**
  - Part A: database, migrations, RLS, roles, admin login, dashboard,
    products, categories, collections, pricing, inventory, users, audit log,
    customer site reading from the data layer, theme system.
  - Part B: media library + storage, brand models, Jewellery Placement Studio
    (admin version of the dev tool and the preview model), showroom
    configuration, website content, CSV import/export, dashboard charts.
- **Theme:** white base with a soft pink gradient by default; preset and
  custom colours chosen by the admin, applied without redeploying.

## Assessment of the existing app

Reusable as is: Product type and helpers, Build Your Look engine and store,
bag and wishlist, recommendations, ModelStage (look photos + preview model),
placement/preview configs, SafeImage, motion system, Playwright suite (64 tests).

Limitations found:

| Area | Finding | Plan |
|---|---|---|
| Catalogue | Bundled `products.json`, read synchronously everywhere via `getProduct` | Keep the synchronous API, back it with a catalogue store hydrated from the data layer; bundled snapshot = last-known fallback |
| Brand | `config/brand.ts` hard-coded | Settings from the database, brand.ts becomes the default |
| Colours | ~300 hard-coded palette classes, dark espresso surfaces | Theme tokens via CSS variables; surface/ink classes renamed (night, day, ink, on-night); presets |
| Prices | Whole rupees as JS numbers | Stored as integer paise (`bigint`) in the database; converted once at the boundary |
| Routing | Single page, no router | `/admin` path (and `?admin` for the private preview) loads a separate lazy admin bundle |
| Placement | Dev-only JSON tool; preview model built offline with SAM in Python | Part B: admin studio that saves placements to PostgreSQL; uploaded transparent PNG/WebP. SAM cannot run on free hosting, so automatic cut-outs stay an offline step |
| Products without photos/placements | Studio assumed every piece has a look photo | Show the product photo and "Model preview unavailable" |
| Performance | Mobile Lighthouse ~61–67 | Unchanged by Part A; admin is a separate chunk |

## Security model

- Roles: owner, product_manager, inventory_manager, viewer (`user_roles`).
- RLS on every table. Anonymous users read only active, non-deleted catalogue
  rows through `public_*` views; purchase cost lives in `product_costs`, which
  only owners and product managers can read.
- Stock changes only through `adjust_stock()` (SECURITY DEFINER, role check,
  row lock, no negative stock, writes the transaction and the audit entry).
- Audit triggers on catalogue, pricing, inventory and role tables; audit rows
  are written only by triggers and functions; owners can read them.
- No public sign-up: admin users are created by an owner through an Edge
  Function that uses the service role key on the server.
