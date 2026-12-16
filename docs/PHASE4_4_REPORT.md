# Phase 4.4 report: cash on delivery, manual UPI and WhatsApp

Date: 16–17 December 2026

## Ways to pay (owner turns them on in Admin › Checkout › Ways to pay)
**UPI (manual)**
- **Owner settings:** the owner enters the business UPI ID and, optionally, the name shoppers see.
- **After placing the order, the shopper sees:**
  - the amount;
  - an **Open my UPI app** button (a `upi://pay` link with the amount and order number filled in);
  - a **QR code** of the same link;
  - the UPI ID with a copy button.
- **"I have paid":** the shopper enters the UPI transaction reference (UTR) and can add a screenshot. The order then shows "The store is checking its account".
- **Not proof by itself:** a screenshot or reference is never treated as payment.
  - Only the owner can mark the order paid.
  - The owner must tick "I have checked that ₹… arrived in our bank / UPI account" and enter the reference seen in their own account.
  - Inventory managers see the payment but cannot mark it paid.
- **Payment not found:** the owner sends it back with a reason. The shopper sees the reason, gets a fresh hold time and can send the details again.
- **Hold time:** an order waiting for UPI payment holds its pieces for the hold time and is cancelled if no details are sent. Once details are sent, it no longer expires while the owner checks.
- **Screenshots are stored privately:**
  - They go in the `payment-proofs` bucket, which is not public: 5 MB maximum, images only.
  - A shopper can add a screenshot only to their own unpaid UPI order, using its secret link.
  - Only the owner and inventory managers can open screenshots, through links that expire after 5 minutes.
- **Test before going live:** some UPI apps limit pre-filled amounts or QR payments to personal UPI IDs. Before opening the shop, make one small test payment to your own UPI ID. A business (merchant) UPI ID is the most reliable.

**Cash on delivery**
- **When the order is placed:** the order is confirmed at once and its pieces are set aside until shipped or cancelled. They do not expire.
- **Paid status:**
  - The order is **not paid** until the owner records the cash, and that is possible only after the order is shipped or delivered.
  - The owner also ticks that the cash was collected.
- **Optional limit:** the owner can set a maximum order amount for cash on delivery. Larger orders must use UPI, and checkout shows why.

**Shop rules**
- Ordering cannot be opened unless there is a delivery charge **and** at least one way to pay.
- UPI cannot be turned on without a valid UPI ID.

## WhatsApp
- **Before ordering:** when ordering is closed, there is an "Enquire on WhatsApp" link. It carries only the pieces and SKUs, never personal details, and the page says an enquiry is not an order.
- **On every order page:** "Message the store on WhatsApp", carrying only the order number.
- **What the website does not do:** no WhatsApp automation and no WhatsApp API messages. The links simply open WhatsApp for the shopper.

## Database (`supabase/migrations/20261217000400_payments.sql`)
- **Settings:** new columns for cash on delivery and UPI, with checks.
- **Orders:** new payment columns (method, reference, private screenshot path, submitted, paid at/by, note).
- **Functions:**
  - `place_order` now needs a payment method and checks it against the owner's settings.
  - `submit_payment_proof` (shopper, by secret link)
  - `confirm_payment` (owner only, needs the "checked my account" confirmation)
  - `reject_payment` (owner only)
  - `can_upload_payment_proof` (used by the storage rule)
- **Visitors can call exactly five functions:** `quote_cart`, `place_order`, `get_order`, `submit_payment_proof` and `can_upload_payment_proof`. This was checked by a test and on the live project.
- **Nobody, the owner included, can set "paid" directly on an order.** The only way is `confirm_payment`.

## Tests
| Suite | Result |
|---|---|
| Unit tests | 35 passed |
| Database tests (PostgreSQL 16, now with a local Storage stand-in) | 82 passed. 8 are new: cash on delivery holds and is paid only after delivery by the owner; limits; UPI pay-to shown only while due; screenshot upload only to your own order; nobody but staff can read screenshots; details are not payment; no expiry while checking; owner-only confirmation with the account check; send-back with reason; nobody sets paid directly |
| Browser tests (desktop, tablet, phone) | 5 new payment journeys plus updated order and checkout journeys |
| Live checks | Screenshot bucket is private with 3 rules. Every table has row level security. Visitors can call exactly the 5 functions above. The security advisor shows only the expected notices. |

## For the owner before opening the shop
1. In Admin › Checkout, enter your UPI ID (and/or turn on cash on delivery), the delivery charge and your GST choice.
2. Place one test order yourself and pay ₹1 by UPI to check the QR and the app link work with your UPI ID.
3. Optional: Supabase's "leaked password protection" (it checks passwords against known leaks) can be turned on under Authentication › Providers › Email. Check that your plan includes it.
