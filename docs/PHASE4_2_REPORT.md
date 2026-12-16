# Phase 4.2 report: bag, checkout and server-side pricing

Date: 16 December 2026

## What shoppers see
- **Checkout button in the bag** opens `#/checkout`.
- **Your details:** signed-in customers are recognised. Guests enter name, email and mobile number and can sign in instead. The account page shows "Continue to checkout" when the bag has pieces.
- **Delivery address:** signed-in customers choose a saved address or add a new one, optionally saving it. Guests fill in the address form, with the same Indian address checks as the account.
- **Order summary** is priced by the store's database, not the browser:
  - every piece is shown at today's price; a complete look is priced piece by piece;
  - stock is checked: "Only 2 available", with **Use 2** and **Remove** buttons;
  - pieces that are made to order are allowed without stock;
  - if a price changed after the shopper added the piece, the old and new prices are both shown, and the shopper must press **Use today's prices** before continuing; a different price is never charged silently;
  - delivery charge, free delivery above an amount, and GST follow the owner's settings.
- **Ordering stays closed until the owner opens it.** Until then the button reads "Online ordering opens soon". If the store has published its WhatsApp number, there is an **Enquire on WhatsApp** button. That message lists only the pieces and SKUs, never personal details, and the page says an enquiry is not an order.
- "Continue to payment" checks the details form. Placing the order comes in 4.3 and payment options in 4.4 and 4.5.

## Owner: Admin › Checkout
- **Open online ordering:** off by default. It cannot be switched on before a delivery charge is set (₹0 is allowed).
- **Delivery charge per order**, **free delivery from**, **smallest order**: all empty until the owner fills them in.
- **States you deliver to:** none selected means all of India.
- **GST:** off by default. When on, the owner chooses whether prices include GST or GST is added. Rates come from each product's GST rate. The page asks the owner to confirm rates with their accountant; no GST number or rate is invented.
- Only the owner can change these settings. Other staff can view them. Changes are audited.

## Database (`supabase/migrations/20261217000200_checkout.sql`)
- `checkout_settings`: a single row; the owner can update it; visitors have no access. The public view `public_checkout_settings` exposes only what checkout shows anyway.
- `quote_cart(items, state)`: callable by anyone.
  - It reads only published products and live stock.
  - It ignores any price the browser sends, except to point out a change.
  - It merges duplicate pieces.
  - Limits: quantity 1–9 per piece, up to 30 lines per order.
- **Same rules in two places, tested together.** `src/domain/checkout.ts` (used by the demo) and the SQL function are checked against the same 19 cases. The database test compares the two answers field by field.

## Tests
| Suite | Result |
|---|---|
| Unit tests | 35 passed (9 new pricing tests) |
| Database tests (PostgreSQL 16) | 55 passed (23 new: 19 shared cases, published products only, settings access, cannot open without a delivery charge) |
| Browser tests (desktop, tablet, phone) | full suite passed. 5 new checkout journeys: closed by default; owner settings for delivery, free delivery and GST; stock fix; price change; looks; phone layout |
| Live check | `quote_cart` run on the live project as an anonymous visitor: correct prices and stock; closed, because nothing is set up yet |

## Still for the owner
Set the delivery charge and GST choice in Admin › Checkout. Keep ordering switched off until order placing (4.3) and payment options (4.4) are in.
