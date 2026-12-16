# Backups and restore

**The Supabase Free plan does not include automatic backups.** Supabase's pricing page lists "Automatic backups: Not included in free"
(checked 16 Dec 2026). Until the plan changes, backups are the owner's job.

## What needs backing up

| Data | Where | How |
| --- | --- | --- |
| Products, prices, stock, collections, settings, audit log | Supabase Postgres | database dump (below) |
| Staff logins | Supabase Auth (`auth.users`) | included in a full dump; otherwise re-invite staff |
| Photos | the website's `public/images` folder (Part A) | kept in the code project; Supabase Storage arrives in Part B |
| Code and migrations | this project folder | keep a copy / Git repository |

## Weekly backup (recommended)

Needs the Supabase CLI and Docker, or plain `pg_dump`.

```bash
# Connection string: Supabase > Connect > "Session pooler". It contains the database password: keep it private.
export DB_URL='postgresql://postgres.uuylnumtkjzknaqtmpcx:<password>@<pooler-host>:5432/postgres'

supabase db dump --db-url "$DB_URL" -f backup/schema.sql
supabase db dump --db-url "$DB_URL" --data-only -f backup/data-$(date +%F).sql
```

Store the files somewhere private (not in a public repository). Keep at least the last 4 weekly copies.

Quick option without tools: **Table Editor → each table → Export → CSV** for `products`, `product_images`, `inventory`,
`inventory_transactions`, `collections`, `collection_products`, `product_categories`, `brand_settings`. (CSV import/export
inside the admin arrives in Part B.)

## Restore

1. Create a new Supabase project (or reset the old one).
2. Run `backup/schema.sql`, then the newest `backup/data-….sql`, in the SQL Editor or with `psql "$DB_URL" -f …`.
3. Repeat steps 2–4 of `PHASE3_SETUP.md` (sign-up off, redirect URLs, Edge Function).
4. If the project URL changed, update `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` in Cloudflare and redeploy.

Test a restore once before relying on it.

## If you upgrade later

Paid Supabase plans include daily backups (Pro: 7-day retention, per the pricing page). Do not upgrade without deciding on the cost first.
