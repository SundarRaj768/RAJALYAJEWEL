# Security review — Phase 4.8

Reviewed on **17 December 2026** against the live Supabase project and the code in this repository. This is a technical
review of the website's own controls; it is not a legal or compliance certification.

## What the public (not signed in) can reach

Checked live with `has_function_privilege('anon', …)`: exactly nine functions, each limited to what it needs.

| Function | What it gives | Protection |
| --- | --- | --- |
| `quote_cart` | prices and stock for a bag | prices always come from the database; costs never included |
| `place_order` | creates an order | server re-prices the bag, checks stock, totals and coupon limits; idempotency key; 3 unpaid orders per hour per email |
| `get_order` | one order | only with its 48-character secret link (order numbers alone show nothing) |
| `can_upload_payment_proof`, `submit_payment_proof` | UPI proof upload | only for that order's link, only while unpaid; proof goes to a **private** bucket; never marks an order paid |
| `get_invoice` | that order's invoice | secret link only |
| `return_info`, `request_return` | that order's return | secret link only; only within the owner's period after delivery |
| `count_tryon` (Phase 5.3) | +1 on an anonymous daily try-on counter | fixed list of events and modes; nothing else can be written; no personal data |

Tables readable by the public: published products, categories, images and showroom content through `public_*` views,
and **published** reviews (only rating, title, text, first name + initial, date). No customer, order, address, payment,
cost or staff data is readable without signing in.

Supabase's advisor lists the `public_*` views as "security definer views". This is intentional: they are the public
catalogue and expose only public columns of active items (never purchase cost). Changing them to invoker views would
require opening the base tables to the public, which is less safe.

## Signed-in customers

Row level security on every table (live check: **0 tables without RLS**). Customers see only their own profile, addresses,
wishlists, saved looks, orders and review status. Customers can never become staff: roles live in `user_roles`, which only
the owner can change, and every admin function checks the role in the database.

## Staff

| Action | Who (checked in the database) |
| --- | --- |
| Confirm payments, record refunds, issue invoices, change settings, coupons | owner |
| Orders, shipping, approve/decline/receive returns, stock | owner, inventory manager |
| Products and reviews moderation | owner, product manager |
| Reports, order list | owner, inventory manager, viewer |

Payments: a UPI screenshot or reference never marks an order paid; the owner must tick that the money is in the account.
Cash on delivery can only be marked paid after shipping. Refunds are only recorded by the owner, only for paid orders,
never more than was paid for the returned pieces, and are never sent by the website.

## Secrets

- The website build contains only the Supabase URL and **publishable** key (public by design). Scanned `dist/` and all
  tracked files: no service-role / secret keys, database passwords, Razorpay keys or private keys.
- The `invite-staff` Edge Function reads the service-role key from Supabase's own environment; it is never in Git.
- Razorpay is not connected (deferred by the owner); no payment keys exist anywhere.

## Browser protections (public/_headers, served by Cloudflare)

HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`, camera/microphone/location
blocked by default, `noindex` + `no-store` for `/admin`, and a **Content-Security-Policy** (new in 4.8) that only allows the
site itself and Supabase, with the one inline start-up script allowed by its hash. `tests/csp.spec.ts` checks the hash
matches every build and that the main pages run under the policy with nothing blocked.

User-written text (reviews, return details, notes) is rejected if it contains `<` or `>` and is always shown as text.
CSV exports escape values that a spreadsheet could run as formulas.

## Changes made in this review

1. Row level security rules now evaluate the signed-in user once per query instead of once per row (Supabase performance
   advice; same rules) — migration `20261217001200_rls_initplan.sql`.
2. Content-Security-Policy added.
3. Free-tier notes updated for Cloudflare Workers (`FREE_TIER.md`).

## Open items for the owner

- **Turn on leaked-password protection** in Supabase: Dashboard → Authentication → the password security settings. It
  blocks passwords known from data breaches. (This setting is not available through the database.)
- Remaining advisor notes are informational: unindexed foreign keys / unused indexes (fine at this size) and two
  counter tables that intentionally have no policies (only database functions use them).
- Have the return policy, invoice details, GST rates and privacy wording checked by your adviser before launch.
