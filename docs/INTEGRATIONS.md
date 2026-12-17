# Free integrations

All on free plans (checked 17 December 2026). Nothing here takes payment details or turns on a paid plan.

| Integration | What it does | Free plan | Status |
|---|---|---|---|
| Cloudflare Turnstile | Bot protection on new orders, return requests and reviews (usually invisible) | free, no request cap, up to 20 widgets | **On** (17 Dec 2026): widget created, Worker secrets set, database check switched on |
| Cloudflare Web Analytics | Page views and speed; no cookies, no personal data | free | **On**: beacon in the live build |
| Sentry (Developer) | Email when the website throws errors; no replay, no tracing, no personal data, order links removed | 1 user, 5,000 errors/month | Ready; switches on when `VITE_SENTRY_DSN` is filled in `.env.supabase` |
| Firebase Cloud Messaging | Opt-in push: order updates for shoppers, new-order alerts for staff | free (no-cost product on the Spark plan) | **On** (17 Dec 2026): project `rajalyajewels`, test notification delivered to the owner's Android phone. iPhone/iPad need the site added to the Home Screen (not set up) |
| WhatsApp | Click-to-chat: footer, product page ("Ask about this piece"), order page (order number only), account help, checkout enquiry; staff send prepared order messages from Customer messages | free (opens the shopper's own WhatsApp; replies from the WhatsApp Business app) | Buttons appear once the owner publishes the WhatsApp number in Admin → Website content (`contact.whatsapp`); hidden while it is empty or a placeholder. The WhatsApp Cloud API is **not** used: Meta charges for order-update messages since 1 Oct 2026 |
| Payments | UPI (manual check) and cash on delivery | ₹0 | Unchanged. Every payment gateway charges a fee per payment |
| Order emails | Order confirmation, every visible update, owner new-order alert | free (Gmail SMTP, about 500/day) | Ready; switches on when the store Gmail app password is set (see below) |
| Delivery | Courier tracking links | ₹0 | Unchanged. Courier APIs (e.g. Shiprocket) need a paid plan for API access |

## How bot protection works

1. Checkout / return / review forms show Cloudflare Turnstile (a box appears only if Cloudflare is unsure).
2. The browser sends the Turnstile token to this website's Worker at `/api/human` (`worker/index.ts`), which checks it
   with Cloudflare using `TURNSTILE_SECRET` and returns a one-time pass signed with `HUMAN_SECRET` (valid 5 minutes).
3. The database (`human_ok`, migration `20261217001400`) accepts a new order, return request or review only with a
   valid, unused pass for that purpose. Switched on by `private.settings.human_check_required`.

Secrets are stored as Worker secrets in Cloudflare and in the database's private schema; never in Git or the website.

## Firebase push: what the owner does (about 10 minutes, free)

1. https://console.firebase.google.com → **Add project** (keep the free Spark plan; Google Analytics can be off).
2. Project settings → **General** → Your apps → **Web** (`</>`) → register → copy `apiKey`, `projectId`,
   `messagingSenderId`, `appId` (these are public).
3. Project settings → **Cloud Messaging** → Web Push certificates → **Generate key pair** → copy the key (public).
4. Project settings → **Service accounts** → **Generate new private key** (a JSON file). This one is secret: do not send
   it in chat; paste it into Supabase when asked (Edge Function secret `FIREBASE_SERVICE_ACCOUNT`).
Already done: `push-send` Edge Function deployed (does nothing until the secret is set) and `push_url` set.
Still to do after the owner's step: fill `VITE_FIREBASE_*` in `.env.supabase`, enable the free `pg_net` extension
(the database uses it to wake `push-send`), then set `push_enabled` to `true`.

## Sentry: what the owner does (free)

https://sentry.io → sign up (Developer plan) → create a **Browser JavaScript** project → copy the **DSN** (public) →
it goes into `VITE_SENTRY_DSN`.

## First live check

Checkout is still off and there are no orders yet. The first real test order (the planned ₹1 UPI test) is also the
first end-to-end test of bot protection. If it fails with "Please confirm you are not a robot", set
`human_check_required` back to `false` and investigate.

## Order emails (free Gmail SMTP)

Transactional only (never marketing): the shopper gets an email when they order and at every update shown on their
order page (status, payment, shipping with tracking, returns, refunds); the owner gets one for each new order. A shopper
with an account who turned "Order updates by email" off gets none.

How: the database queues what happened (`email_outbox`, migrations `20261217001800`/`1900`), and wakes the
`email-send` Edge Function, which writes each email from the order itself and sends it through the store's Gmail over
SMTP (port 465; Edge Functions block 25 and 587). Sent rows are deleted; failures are retried up to 5 times and shown in
Admin → Customer messages. Off until `private.settings.email_enabled = 'true'`.

Free limits: personal Gmail sends about 500 emails a day. Brevo's free plan would also work, but it replaces a Gmail
sender address unless you own a domain, so Gmail SMTP is used.

### What the owner does (about 10 minutes, free)

1. Use a Gmail for the store (a new one like `rajalyajewel@gmail.com` is best). Turn on **2-Step Verification**
   (myaccount.google.com → Security).
2. myaccount.google.com/apppasswords → create an app password named "Rajalya Jewel website" → copy the 16 letters.
3. Supabase → Edge Functions → **Secrets** → add `SMTP_USER` = the Gmail address and `SMTP_PASS` = the app password.
4. Supabase → Authentication → **Emails → SMTP Settings** → Enable custom SMTP: host `smtp.gmail.com`, port `465`,
   username = the Gmail address, password = the same app password, sender name `Rajalya Jewel`. This makes sign-up
   confirmation and password-reset emails reach every customer (Supabase's built-in mail only reaches the project team).
5. Tell the developer; `email_enabled` is switched on and the owner presses **Send me a test email** in Customer messages.
