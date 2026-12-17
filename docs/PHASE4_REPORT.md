# Phase 4 report — e-commerce

Completed **17 December 2026**. Live at https://rajalyajewel.sundarraj768.workers.dev (Cloudflare Workers, deployed from
GitHub `SundarRaj768/RAJALYAJEWEL` on every push to `main`), with Supabase as the database.

## What is built

| Step | Result |
| --- | --- |
| 4.1 Accounts | customer sign-up/sign-in, profile, addresses, wishlist and saved looks, data view, deletion request |
| 4.2 Checkout | bag priced and stock-checked by the database; delivery charge, free-delivery threshold, states, GST setting |
| 4.3 Orders | order numbers per year, secret order links, pieces held while unpaid, automatic release |
| 4.4 Payments | cash on delivery and manual UPI (QR, reference, private screenshot); owner confirms; WhatsApp help link |
| 4.5 Razorpay | **deferred by the owner** (transaction fees); nothing connected |
| 4.6 Shipping | couriers with the owner's tracking links, shipment details, tracking updates, customer messages sent by staff |
| 4.7 | coupons; invoices (financial-year numbers, "Tax invoice" only when GST-registered with a GSTIN, CGST/SGST or IGST); verified-buyer reviews published after approval; returns (off until the owner sets the period, manual refunds) |
| 4.8 | IST sales report (collected vs waiting money kept apart, best sellers, payment methods, coupons, CSV); security review (`SECURITY_REVIEW.md`); QA |

Also in this phase: the brand is now **Rajalya Jewel** with an original RJ monogram, and the showroom cabinets use the
site's blush theme instead of green velvet.

## Quality checks (17 Dec 2026)

| Check | Result |
| --- | --- |
| TypeScript, lint | clean, 0 errors |
| Unit tests (shared rules) | 51 passed |
| Database tests (real Postgres, all migrations) | 122 passed — the database and the website use the same pricing, coupon, invoice and report rules, compared case by case |
| Browser tests (phone, tablet, desktop) | 142 passed |
| Lighthouse, phone, home page | Accessibility 100, Best practices 100, SEO 100, layout shift 0, first paint 2.0 s. The performance score could not be measured: the opening animation fades the main content in, so Lighthouse finds no "largest paint". Worth tuning in Phase 5. |
| Live database | every table has row level security; the public can call only 8 order-link functions; payment proofs bucket private |

## Before launch — the owner's list

1. Admin › Checkout: delivery charge, cash on delivery and/or UPI ID, GST (on only if registered), website address.
2. Admin › Checkout › Invoice details: business name, address, state; GSTIN and HSN only if you have them.
3. Admin › Checkout › Returns: decide your policy and number of days (off until then).
4. Couriers: add each courier's tracking link.
5. Place a ₹1 UPI test order and confirm it end to end.
6. Supabase: turn on leaked-password protection.
7. Have the return policy, invoice/GST details and privacy wording checked by your adviser.
8. Free plans: Supabase pauses after about a week without activity and has no automatic backups (`FREE_TIER.md`,
   `BACKUP_RESTORE.md`); re-check both providers' terms for a commercial shop.
9. Later: Razorpay (needs merchant keys and your approval), automatic order emails (needs an email provider).

Next: Phase 5 (virtual try-on and smart stylist) — groundwork is parked in `src/tryon`.
