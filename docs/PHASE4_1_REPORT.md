# Phase 4.1 report: customer accounts

Date: 16 December 2026

## What customers get (page: `#/account`, person icon in the header)
- **Create account** with name, email, optional mobile, password (at least 10 characters). On the live site Supabase sends a verification email first.
- **Sign in**, **forgot password** (reset link by email), **Continue with Google** (works only after Google is set up in Supabase; until then it says so plainly).
- **Profile**: name and mobile; the email shows whether it is verified.
- **Addresses** (India only): add, edit, delete, choose the default. Checks: 6-digit PIN code not starting with 0, 10-digit mobile, required fields, state from the list of Indian states and union territories.
- **Wishlist** and **Saved looks**: anything saved as a guest moves into the account at sign-in and nothing is lost. After that, changes are saved to the account and follow the customer to other devices. The page shows "Saving to your account…" / "Saved to your account", or a clear message if the account could not be reached.
- **Notifications**: order updates by email are on; offers by email and WhatsApp are **off** until the customer switches them on.
- **Privacy**: "Show my data" lists everything kept about the customer. "Request deletion" records the request for the store and the audit log; the store completes it.
- **My orders / Track an order / Returns**: honest empty pages until checkout arrives in 4.2 to 4.7.
- **Help**: WhatsApp link that carries only a greeting, no personal details.
- Guests can still browse, use the studio and keep a wishlist without an account.

## Database (`supabase/migrations/20261217000100_customers.sql`)
- New sign-ups are customers. Being staff depends only on `user_roles`, which only the owner can change (trigger `role_marks_staff`).
- Tables: `customer_profiles`, `customer_addresses`, `wishlists` / `wishlist_items`, `saved_looks` / `saved_look_items`. Row level security on all of them: each customer sees only their own rows. The owner can read profiles and addresses for support. Visitors who are not signed in have no access.
- Functions: `set_default_address`, `sync_wishlist`, `save_look` (both accept only products that are published), `request_account_deletion` (audited), `my_data`.
- Names are stripped of `<` and `>`. Card numbers, bank details and similar data are never collected.

## Tests
| Suite | Result |
|---|---|
| Type check, lint | clean |
| Unit tests | 26 passed |
| Database policy tests (PostgreSQL 16) | 32 passed, including 6 new customer tests: own rows only, cannot read other customers' addresses, cannot make themselves staff, unpublished products refused, anon refused, deletion audited |
| Browser tests (desktop, tablet, phone) | 94 passed, including 4 new customer journeys: guest lists move into the account and come back after signing in again; profile, address validation, default address, preferences off by default, data view, deletion request; a customer cannot get into the admin; the account pages fit a phone without sideways scrolling |
| Live update script | `supabase/update-live.sql` checked on a copy of the live project's current state: applies cleanly in one transaction |

## Demo mode notes
- Accounts live in this browser only. No emails are sent and the email counts as verified at once.
- The demo keeps only a hash of the password, never the password itself.

## Still to do before customers use the live site
1. Apply `supabase/migrations/20261217000100_customers.sql` to the live project (needs your approval). Phase 3 Part B was applied to the live project on 16 Dec 2026.
2. In Supabase > Authentication:
   - keep **email sign-ups on**, because customers need them;
   - keep **Confirm email** on;
   - set the Site URL and redirect URLs to the website address once it is deployed.
   Staff safety does not depend on turning sign-ups off: a new sign-up is always a customer.
3. Optional: set up Google sign-in (a Google Cloud OAuth client; free).
4. Supabase's built-in email sender is only for testing and sends a small number of emails per hour. Before launch, connect your own email (SMTP) service under Authentication > Emails. See docs/FREE_TIER.md.
