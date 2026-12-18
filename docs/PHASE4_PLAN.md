# Phase 4: e-commerce plan

Website: https://rajalyajewel.rajalya.workers.dev (was rajalyajewel.sundarraj768.workers.dev until 19 Dec 2026) (Cloudflare Workers static assets, deployed automatically from GitHub SundarRaj768/RAJALYAJEWEL, branch main, build `npm run build:live`).

Built on top of the existing showroom, studio and admin. Nothing is rebuilt. Each step is finished and tested before the next one starts.

| Step | What | Status |
|---|---|---|
| 4.1 | Customer accounts: register, sign in, reset password, profile, addresses, wishlist and saved looks in the account, notification choices, data view, deletion request | **Done.** Live on Supabase since 16 Dec 2026. |
| 4.2 | Bag, checkout, server-side price and stock checks | **Done.** Live on Supabase since 16 Dec 2026; ordering stays closed until the owner sets it up. |
| 4.3 | Orders, order numbers, stock reservation | **Done.** Live on Supabase since 16 Dec 2026. |
| 4.4 | Cash on delivery, manual UPI (private payment proof), WhatsApp enquiry | **Done.** Live on Supabase since 16 Dec 2026. |
| 4.5 | Razorpay in **test mode only** (stays off until merchant keys and owner approval) | **Deferred by the owner** (transaction fees; revisit when orders grow) |
| 4.6 | Shipping, tracking (manual entries, no paid courier APIs), order emails | **Done.** Live on Supabase since 17 Dec 2026. Messages are sent by staff; automatic sending needs a provider. |
| 4.7 | Coupons, invoices (FY numbering, GST only when registered), verified-buyer reviews with approval, returns (owner-set period, manual refunds) | **Done.** Live on Supabase since 17 Dec 2026. Returns stay off until the owner sets a period. |
| 4.8 | Sales reports in IST (collected and waiting money kept apart), security review, full QA | **Done.** 17 Dec 2026. See PHASE4_REPORT.md and SECURITY_REVIEW.md. |

## Rules carried through every step
- Customers and staff are separate. A customer can never become staff by signing up or editing their profile: roles live in `user_roles`, which only the owner can change, and a database trigger keeps `profiles.kind` in step with it.
- Prices, discounts and stock are always re-checked in the database; the browser's numbers are never trusted.
- No payment is marked paid from the browser. Razorpay stays disabled until real keys and the owner's approval.
- No fake reviews, tracking events, sales figures, GST details or return periods.
- No paid SMS, paid shipping APIs, WhatsApp automation or paid plans are switched on.
- Marketing messages are off unless the customer turns them on.
