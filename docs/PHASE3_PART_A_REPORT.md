# Phase 3 — Part A report

Date: 16 December 2026 · Status: **Part A complete in demo mode; database ready for Supabase; live connection not yet exercised**

## What was built

**Database (Supabase / PostgreSQL)** — `supabase/migrations/*`, one-paste `supabase/setup.sql`
- Tables for profiles, roles, categories, collections, products, variants, images, tags, specifications, related products,
  costs (separate table), inventory, stock transactions and adjustments, business settings, brand settings, website settings,
  banners, featured sections, content, announcements, models, poses, assets, placements and showroom configuration
  (the last group is used in Part B).
- UUID keys, money in paise (`bigint`), soft delete, `updated_at` / `updated_by` stamps.
- Row level security on every table. Customers (anonymous) read only six public views: active products, visible categories,
  published collections, images, related products and public settings. No purchase cost is in any public view.
- Stock changes only through `adjust_stock()`: row lock, never below zero, every change logged.
- Product saves are one transaction (`save_product`): fields, images, collections and cost succeed or fail together.
- Publishing requires a main photo (checked in the database).
- Audit log: written by triggers and functions, readable by the owner, cannot be edited or deleted; no passwords or tokens stored.
- The last owner cannot be demoted or disabled.
- Edge Function `invite-staff` (secret key stays server-side). No public admin sign-up.

**Admin portal** — `#/admin` (also `/admin` on Cloudflare)
- Sign-in, password reset (set new password after the email link), sign-out, session handling, role-based menu and pages.
- Dashboard: real catalogue and stock numbers only; no sales or revenue figures.
- Products: search, filters, sort, pagination, bulk publish / unpublish / archive / move category, duplicate.
  Editor with all fields, MRP ↔ discount calculation, GST, time-limited promotion, internal purchase cost and margin
  (owner and product manager only), photos by link, collections, stock summary, publish / unpublish / archive, view on site.
- Categories, Collections, Pricing view, Inventory (adjust dialog with seven movement types, history), Users & roles,
  Audit log with field-by-field changes, **Branding & theme** (5 presets + own accent and tint, live preview, business name).
- Light (white-pink) and dark admin themes, collapsible sidebar, toasts, confirmations, skeletons, empty and error states, phone layout.

**Website**
- Reads the catalogue from the backend; keeps working from the last saved catalogue if the network fails.
- White + pink default theme (Blush Pearl). The owner's theme choice applies on the next page load, with no redeploy;
  text colours are adjusted automatically to stay readable (WCAG AA tested for every preset).
- New categories and products added in the admin appear in the showroom and product pages.
  A product without a model placement shows its own photo (placements come in Part B).

## Roles

| Can… | Owner | Product manager | Inventory manager | Viewer |
| --- | :-: | :-: | :-: | :-: |
| See catalogue and stock | ✓ | ✓ | ✓ | ✓ |
| Create / edit products, prices, collections | ✓ | ✓ | | |
| See / edit purchase cost | ✓ | ✓ | | |
| Record stock movements | ✓ | | ✓ | |
| Delete categories / collections | ✓ | | | |
| Users, branding, audit log | ✓ | | | |

Enforced twice: in the app (menus, buttons, pages) and in the database (RLS and function checks).

## Tests (all passing)

| Suite | Result |
| --- | --- |
| Database policy tests on PostgreSQL 16 (`npm run test:db`) | 19 / 19 |
| Unit tests: money, discounts, promotions, stock rules, validation, theme contrast and sanitising | 26 / 26 |
| Browser tests: admin flows (login, roles, product lifecycle, draft hidden from site, cost never public, validation, stock below zero refused, theme reaches site, categories, users, audit, dark mode, password reset, phone) | 12 / 12 |
| Browser tests: existing showroom / studio / site suite on desktop, tablet, phone | 76 passed, 29 skipped by design (layout-specific tests) |
| `setup.sql` on a fresh database, owner bootstrap, rollback on failure | checked |
| TypeScript, lint, `npm audit` | clean, 0 vulnerabilities |

## Not yet verified — please read

- **The live Supabase connection has not been run.** This workspace cannot reach supabase.co, and the claude.ai preview
  cannot call other sites. The SQL was tested on PostgreSQL 16 with a stand-in for Supabase's auth schema, and the
  app code was checked against the schema, but the first real test happens after `setup.sql` is run and the site is
  deployed. Expect one round of small fixes.
- Email delivery for invitations and password resets uses Supabase's built-in email, which is rate-limited; a custom SMTP
  sender is recommended before real use.
- Free-tier limits and commercial-use terms must be re-checked before going public (`docs/FREE_TIER.md`).
- No automatic backups on the free plan (`docs/BACKUP_RESTORE.md`).

## Part B (next)

Media library on Supabase Storage (uploads, policies), brand models, Jewellery Placement Studio (draft / publish),
showroom configuration, website content editor, CSV import / export, dashboard charts.

## Files

- Setup: `docs/PHASE3_SETUP.md`, `supabase/setup.sql`, `supabase/make-owner.sql`, `.env.example`, `.env.supabase`
- Database: `supabase/migrations/`, `supabase/seed.sql`, `supabase/tests/`, `supabase/functions/invite-staff/`
- Admin: `src/admin/`; data layer: `src/api/`, `src/domain/rules.ts`; theme: `src/theme/presets.ts`
- Tests: `tests/admin.spec.ts`, `tests/admin-mobile.spec.ts`
- Docs: `docs/BACKUP_RESTORE.md`, `docs/FREE_TIER.md`, this report
