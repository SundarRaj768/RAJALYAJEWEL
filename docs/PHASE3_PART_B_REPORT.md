# Phase 3 — Part B report

Date: 16 December 2026 · Status: **built and tested in demo mode; database changes ready, waiting to be applied to Supabase**

## What was added

| Area | What the owner can do |
| --- | --- |
| Media library | Upload WebP/JPEG/PNG (resized in the browser, max 5 MB, no face editing), filter by type, alt text, copy link, delete (owner only, refused while a photo is in use). Product editor gets "Choose from media library". Live mode stores files in the Supabase Storage bucket `media`. |
| Brand models | Models with notes, "written permission for commercial use" switch, default model for the website, poses marked **Clean** (no jewellery worn) or **Wearing jewellery**. A pose cannot be published until permission is recorded. |
| Placement Studio | On a clean pose: choose product, slot, side and a transparent cut-out; drag, corner-resize (keeps proportions), arrow-key nudge, rotate, opacity, layer, flip. Save draft → publish; editing a live placement creates a new draft so the website does not change until publish. Version number per placement. Never allowed on photos already showing jewellery. |
| Website | The preview model now reads published placements from the database. Until the owner confirms permission and publishes the pose, the site keeps the built-in preview. |
| Showroom | Category order and visibility for the showroom and studio, opening animation on/off. Owner only. |
| Website content | Announcement bar, Our Story heading and text, address, phone, email, hours, WhatsApp. Plain text only (HTML refused). Draft/publish; empty = site keeps its current text. |
| Import & export | Products to CSV (cost column only for owner/product manager; formula-injection safe). Import checks every row first (unknown category, bad SKU, prices, duplicates) and saves all rows in one transaction or none. Stock is not imported. |
| Dashboard | Units available by category, and active/draft/inactive by category. |
| Account | Change password from the admin header. |

## Database (supabase/migrations/20261216000700_hardening.sql, 20261216000800_part_b.sql, supabase/seed_studio.sql)

- `media_assets` table with RLS; Storage bucket `media` (public read, images only, 5 MB) with upload/replace for owner and product manager, delete for owner.
- Guards: publish a pose only with permission and a photo; place jewellery only on clean poses; publish a placement only with a cut-out.
- Functions: `publish_placement`, `unpublish_placement`, `publish_showroom` (owner), `import_products` (all rows or none).
- Public views: `public_studio_pose`, `public_placements`, `public_content`, `public_showroom` (published rows only).
- Studio seed: the current studio model, its clean pose and the 17 live placements (permission off, so nothing changes on the site until the owner confirms it).

## Tests

| Suite | Result |
| --- | --- |
| Database (PostgreSQL 16): Part A 19 + Part B 7 | 26 / 26 |
| Unit tests | 26 / 26 |
| Browser tests, all suites incl. 7 new Part B flows | 83 passed (layout-specific tests skipped on other screen sizes) |
| TypeScript, lint, npm audit | clean |

## Not done yet / open

- **Part B migration is not yet applied to the live Supabase project**: Supabase asked for confirmation twice and the request timed out. Part A is live in the database.
- The owner login still has to be created in Supabase (Authentication → Users), then set to Owner.
- Public website deployment (Cloudflare Pages) waits for the owner's approval.
- In demo mode, uploads are kept in this browser only (about 3 MB in total).
