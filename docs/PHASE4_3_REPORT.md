# Phase 4.3 report: orders, order numbers and stock holds

Date: 16 December 2026

## What shoppers get
- **Place order** on the checkout page. The button shows the total.
  - The database prices the bag again before the order is made. If the total the shopper saw is different, nothing is ordered: the new total is shown and the shopper is asked to check it.
  - A double tap or a retry never makes two orders. Each checkout visit has one key.
- **Order number** like `EL-2026-000001`.
  - The letters are the owner's prefix, set in Admin › Checkout; the default is `ORD`.
  - The year is the year in India (IST), and the number counts up through that year.
- **Order page** with a long secret link (`#/order/…`).
  - The order number alone does not open an order, so guessing numbers shows nothing.
  - The page shows the pieces, totals, delivery address, status, payment status and a history of real events only.
- Signed-in customers see their orders under **Account › My orders**. "Show my data" now includes their orders.
- **Payment is not taken on the website yet.** The order says "Waiting for payment", and the page says the store will contact the shopper to arrange payment. Payment options come in Phase 4.4 and 4.5.

## Stock holds
- **Placing an order** holds the pieces: stock is reserved, so the pieces are no longer available to others. This is recorded in the inventory history.
- **Two shoppers, one last piece:** the stock rows are locked while the order is placed, so only one of them gets it. The other is told the piece has just been bought.
- **Unpaid orders** hold their pieces for a set time, then are cancelled automatically and the pieces go back on sale.
  - The time is set by the owner (Admin › Checkout › "Hold unpaid orders for"); the default is 30 minutes.
  - The customer sees the reason: "Payment was not received in time".
- **Cancelled:** held pieces are released.
- **Shipped:** held pieces leave stock, recorded as "Sold (shipped)".
- **Made-to-order pieces** can be ordered without stock and hold nothing.
- **Spam protection:** at most 3 unpaid orders per email in an hour.

## Staff: Admin › Orders
- A list with filters (open, each status, all), search by number, name or email, and times in IST.
- **Order details:** customer, delivery address, pieces, totals and full history.
- **Next steps:** confirm → packed → shipped → delivered, and cancel from any step before shipping.
  - Cancelling needs a reason, which the customer sees on their order page.
- **Who can do what:**
  - The owner and inventory managers can move orders along.
  - Viewers can read orders only.
  - Product managers do not see orders, because orders hold customers' addresses.
- **Nobody can mark an order paid.** No function does that yet, and staff cannot edit orders directly. Payment confirmation arrives with the payment options.

## Database (`supabase/migrations/20261217000300_orders.sql`)
- **Tables:** `orders`, `order_items` (price and name snapshots), `order_events` (history) and `order_counters`. All have row level security. Visitors cannot read any of them.
- **Functions:**
  - `place_order` and `get_order` (by secret link) are callable by visitors.
  - `set_order_status` and `admin_order` are for staff only.
  - `expire_unpaid_orders`
  - `order_stock` is internal.
- **Grants:** Supabase gives new functions to visitors by default, so staff-only functions are taken back explicitly. A test now checks that visitors can call exactly three functions: `quote_cart`, `place_order` and `get_order`. The live project was checked the same way.

## Tests
| Suite | Result |
|---|---|
| Unit tests | 35 passed |
| Database tests (PostgreSQL 16) | 73 passed. 18 are new: order number, link, holds, double tap, total changed, stock, server-side contact and address checks, made-to-order, login email, spam limit, last-piece race, who sees what, nobody can mark paid, steps, cancel, ship, expiry, and the visitor function allowlist |
| Browser tests (desktop, tablet, phone) | Full suite passed, including 6 new order journeys |
| Live checks | All tables still have row level security. A test order on the closed shop was refused (nothing is set up yet), and no order was created. |
