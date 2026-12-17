# Phase 4.6 report: shipping, tracking and customer messages

Date: 17 December 2026

## Shipping
- **Shipping an order:** a packed order is shipped with **Ship order**. Staff choose the courier and enter the tracking number (AWB); the expected delivery date and a note for the customer are optional.
  - The order cannot become "Shipped" without courier details.
  - "Hand delivery by the store" needs no tracking number.
- **Couriers:** listed in Admin › Checkout › Couriers. The starting list is India Post, Blue Dart, DTDC, Delhivery, Ekart, Xpressbees, Shadowfax, Professional Couriers and Hand delivery.
  - **No tracking addresses are filled in.** The owner adds each courier's real tracking page (an https address with `{awb}` where the tracking number goes).
  - Without that page, customers see the courier and tracking number but no link.
- **Corrections:** courier details can be corrected while the order is on its way. The customer's history records the change.
- **Delivery updates:** staff can add "In transit", "Out for delivery", "Delivery attempted" or their own note. These are the store's own updates, labelled as such.
- **No live tracking is invented:** the website does not track parcels by itself and has no courier API.
- **Delivered:** marking an order delivered records the delivery date on the shipment.

## What the customer sees on the order page
- An **On its way / Delivered** card with the courier, tracking number (with a copy button), expected date and a **Track on the courier's website** button when the owner has added that courier's page.
- The store's delivery updates in the history.
- A note that updates come from the store and that the courier's own website has the latest scan.

## Customer messages
- **Queued for every step that matters to the customer:** order received, payment received, payment not found, shipped, delivery update, delivered, cancelled. This includes orders cancelled automatically when unpaid.
- **Customer opt-out:** if a signed-in customer has turned off order emails in their account, the message is recorded as skipped.
- **Sending:** staff use **Admin › Customer messages**, or the order's **Messages to the customer** section.
  - **Email** opens their own mail app with the message ready.
  - **WhatsApp** opens WhatsApp to the customer's number with the message ready.
  - **Mark sent** records the channel used.
- **What a message contains:** the order number, the status, courier details where relevant, and the order link (using the website address set in Admin › Checkout). It never contains the delivery address or payment details.
- **Nothing is sent automatically.** Automatic email or WhatsApp sending needs a provider (an email service, or the WhatsApp Business API), which is not chosen or approved. It stays off.
- **Who can see messages:** owners and inventory managers only. Product managers, viewers and customers cannot.

## Database (`supabase/migrations/20261217000500_shipping.sql`)
- **Tables:**
  - `couriers`: staff can read; only the owner can change.
  - `shipments`: customers read their own; staff read all; changes only through functions.
  - `notifications`: owner and inventory managers read; changes only through functions and the trigger.
  - `checkout_settings.site_url`: set on the live project to https://rajalyajewel.sundarraj768.workers.dev; the owner can change it.
- **Functions:**
  - `save_shipment`, `add_tracking_update`, `mark_notification_sent` (staff only).
  - `set_order_status` now requires a shipment before "shipped" and records delivery on the shipment.
  - Trigger `queue_notification` on order events.
- **Visitors can still call only the 5 shop functions.** Checked on the live project.

## Tests
| Suite | Result |
|---|---|
| Unit tests | 35 passed |
| Database tests | 89 passed. 7 are new: shipping needs courier and tracking number; courier link only from the owner's page; hand delivery; store updates only while shipped; delivery recorded; who can ship and read; courier rules; messages queued per step and skipped when the customer opted out; only order staff can mark them sent |
| Browser tests | 2 new journeys: courier link, ship and update, as seen by the customer; message preview, mail and WhatsApp links, mark sent. Order and payment journeys were updated for the new ship step |
