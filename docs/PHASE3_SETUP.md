# Going live with Supabase (Phase 3 Part A)

The site and admin run in **demo mode** until a Supabase project is connected. Demo data lives in one browser only.
The steps below connect the real database. Do them once, in order.

> The private preview on claude.ai always stays in demo mode: that preview page is not allowed to call other
> websites, so it cannot reach Supabase. The live connection works on Cloudflare Pages, or on a computer with `npm run dev`.

Project: `https://uuylnumtkjzknaqtmpcx.supabase.co` (public URL and publishable key are already in `.env.supabase`).

## 1. Create the database (5 minutes)

1. Supabase dashboard → your project → **SQL Editor** → **New query**.
2. Open `supabase/setup.sql`, copy all of it, paste, press **Run**.
   It creates every table, the security rules (row level security), the functions, and the 26 products, 9 categories and 7 collections.
   It runs as one transaction: if anything fails, nothing is created and you can run it again.
3. Run it **only once** on a new, empty project. A second run fails ("already exists") and changes nothing.

Check: **Table Editor** shows `products` with 26 rows.

### Part B update (projects created before Part B)

Run `supabase/migrations/20261216000700_hardening.sql`, then `supabase/migrations/20261216000800_part_b.sql`, then `supabase/seed_studio.sql` in the SQL Editor (once each). New projects get all of this from `setup.sql`.

## 2. Turn off public sign-up

**Authentication → Sign In / Providers → Email**: keep Email enabled, and turn **off** "Allow new users to sign up".
Staff accounts are created only by the owner.

**Authentication → URL Configuration**:
- Site URL: your Cloudflare address, e.g. `https://aurum-ivory.pages.dev`
- Redirect URLs: add `https://aurum-ivory.pages.dev/admin` (and `http://localhost:5173/admin` for local testing)

## 3. Make yourself the owner

1. **Authentication → Users → Add user → Create new user**: your email, a strong password, tick **Auto Confirm User**.
2. SQL Editor → open `supabase/make-owner.sql`, replace `you@example.com` (3 places) with that email, **Run**.
   The last line should show your email with role `owner`.

## 4. Staff invitations (Edge Function)

The **Invite staff** button calls the `invite-staff` function, which uses the secret key on Supabase's servers only.

- Dashboard → **Edge Functions → Deploy a new function → Via Editor**, name it `invite-staff`,
  paste `supabase/functions/invite-staff/index.ts`, **Deploy**.
- Or with the CLI: `supabase functions deploy invite-staff --project-ref uuylnumtkjzknaqtmpcx`
- Optional secret `ALLOWED_ORIGIN` = your site address (limits which site may call it).

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically. Never copy the secret key anywhere else.

## 5. Deploy the website (Cloudflare Pages)

Do this only after the design is approved: the `pages.dev` address is public.

- Build command: `npm run build` · Output directory: `dist`
- Environment variables (Production):
  - `VITE_SUPABASE_URL` = `https://uuylnumtkjzknaqtmpcx.supabase.co`
  - `VITE_SUPABASE_PUBLISHABLE_KEY` = the `sb_publishable_…` key
- Or build locally with `npm run build:live` (reads `.env.supabase`) and upload `dist/` with `npx wrangler pages deploy dist`.

The admin is at `https://<your-site>/admin`.

## 6. Check

- Website loads the products; draft products do not appear.
- `/admin` → sign in as owner → Dashboard shows 26 products.
- Edit a price → reload the website → the new price shows.
- Branding & theme → pick a preset → Save → the website changes colour on reload.

## Keys: what goes where

| Key | Where | Public? |
| --- | --- | --- |
| Project URL | website env (`VITE_SUPABASE_URL`) | yes |
| Publishable key `sb_publishable_…` (or legacy anon key) | website env | yes, by design; RLS protects data |
| Secret key `sb_secret_…` / service_role | Supabase Edge Functions only | **never** in the website, chat, or Git |
| Database password | Supabase only | **never** |

## Developers

- Local database tests: `PGHOST=/tmp/pg PGPORT=54329 scripts/db-reset.sh && npm run test:db`
- Rebuild `setup.sql` after changing migrations or seed: `npm run db:setup-sql`
- New changes after go-live go in a new migration file; run only that file in the SQL Editor (or `supabase db push`).

## Live status (16 Dec 2026, 20:55 IST)
- Part B applied to the live project as migrations `part_b` and `seed_studio`. Checked: 17 published placements, 16 media records, the private-write/public-read `media` storage bucket, 8 content keys, 1 published showroom setting, every table has row level security.
- The studio model photo is **not shown on the live site yet**: it waits until the owner confirms the model's permission for commercial use in Admin > Brand models and publishes the pose. Until then the site uses the bundled preview.
- Security advisor: only the expected notices remain. The `public_*` views show public columns only, and the role-check helper functions are intentional.
