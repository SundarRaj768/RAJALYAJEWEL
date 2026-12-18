import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HumanCheck } from '../security/HumanCheck';
import type { HumanCheckHandle } from '../security/HumanCheck';
import type { ReactNode } from 'react';
import { ArrowLeft, Lock, RefreshCw } from 'lucide-react';
import { getBackend } from '../api';
import { getCustomerApi, PHONE_RE, validateAddress } from '../api/customer';
import type { Address, AddressInput, CustomerApi } from '../api/customer';
import { AddressFields, blankAddress } from '../account/AddressFields';
import { startCustomerSync, useCustomer } from '../account/sync';
import { Badge, Button, Card, FeedbackProvider, TextInput, useToast } from '../admin/ui';
import { getProduct } from '../data/catalog';
import { idsReady, refreshCatalogue, siteIdOf } from '../data/live';
import { COUPON_PROBLEM_TEXT, LINE_PROBLEM_TEXT, QUOTE_PROBLEM_TEXT } from '../domain/checkout';
import type { Quote, QuoteLine } from '../domain/checkout';
import type { PaymentOptions } from '../domain/orders';
import { isLook } from '../state/bagReducer';
import { useSiteSettings } from '../state/siteSettings';
import type { BagLine } from '../types';
import { asset, formatPrice } from '../utils/format';
import { cartItems, readBag, setPieceQuantity, writeBag } from './bag';
import { OrderPage } from './OrderPage';
import { InvoicePage } from './InvoicePage';

const rupees = (minor: number) => formatPrice(minor / 100);
/** The store's minimum order, and how much more the bag needs. */
const minimumText = (min: number, bag: number) => `The minimum order is ${rupees(min)}. Add ${rupees(Math.max(0, min - bag))} more to place your order.`;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const tokenOf = () => /^#\/?order\/([0-9a-f]{48})/.exec(window.location.hash)?.[1] ?? null;
const invoiceOf = () => /^#\/?invoice\/([0-9a-f]{48})/.exec(window.location.hash)?.[1] ?? null;

export default function CheckoutApp() {
  const [token, setToken] = useState(tokenOf);
  const [invoice, setInvoice] = useState(invoiceOf);
  useEffect(() => {
    document.title = `${tokenOf() ? 'Your order' : 'Checkout'} · ${useSiteSettings.getState().name}`;
    startCustomerSync();
    const on = () => { setToken(tokenOf()); setInvoice(invoiceOf()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <div className="account-root">
      <FeedbackProvider>
        {invoice ? <InvoicePage token={invoice} /> : token ? <OrderPage token={token} /> : /^#\/?(order|invoice)\//.test(window.location.hash) ? <Shell><NotFound /></Shell> : <Checkout />}
      </FeedbackProvider>
    </div>
  );
}

function NotFound() {
  return (
    <div className="a-card mx-auto max-w-[520px] p-8 text-center">
      <h1 className="font-serif text-[30px]">Order not found</h1>
      <p className="mt-2 text-[14px] text-a-muted">Please use the full link from your order confirmation, or sign in to see your orders.</p>
      <a href="#/account/orders" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-a-accent px-6 text-[14px] text-a-accent-ink">My orders</a>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const site = useSiteSettings();
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-5 pb-16 md:px-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <a href="#/" className="inline-flex min-h-11 items-center gap-2 text-[13.5px] text-a-muted hover:text-a-text"><ArrowLeft size={16} /> Back to the showroom</a>
        <span className="font-serif text-[22px]">{site.name}</span>
      </div>
      {children}
    </div>
  );
}

function Checkout() {
  const toast = useToast();
  const { customer, ready } = useCustomer();
  const [bag, setBag] = useState<BagLine[]>(readBag);
  const [catalogueReady, setCatalogueReady] = useState(false);
  // the bag is checked against the catalogue the shopper saw; load it only if this browser has none yet
  useEffect(() => {
    let done = false;
    void idsReady.then(() => {
      done = true;
      setBag(readBag());
      setCatalogueReady(true);
    });
    const t = setTimeout(() => {
      if (!done) void refreshCatalogue();
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [pricing, setPricing] = useState(false);
  const [api, setApi] = useState<CustomerApi | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [chosen, setChosen] = useState<string>('new');
  const [draft, setDraft] = useState<AddressInput>({ ...blankAddress });
  const [saveToAccount, setSaveToAccount] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [guest, setGuest] = useState({ full_name: '', email: '', phone: '' });
  const [placing, setPlacing] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const humanRef = useRef<HumanCheckHandle>(null);
  const [coupon, setCoupon] = useState<string | null>(null);
  const [payOptions, setPayOptions] = useState<PaymentOptions | null>(null);
  const [method, setMethod] = useState<'cod' | 'upi_manual' | null>(null);
  useEffect(() => void getBackend().then((b) => b.getPaymentOptions()).then(setPayOptions, () => setPayOptions(null)), []);
  const codAllowed = !!payOptions?.cod_enabled && (payOptions.cod_max_order_minor == null || (quote?.total_minor ?? 0) <= payOptions.cod_max_order_minor);
  const upiAllowed = !!payOptions?.upi_enabled;
  // pick a sensible default, and drop a choice that is no longer allowed
  useEffect(() => {
    if (method === 'cod' && !codAllowed) setMethod(upiAllowed ? 'upi_manual' : null);
    else if (method === 'upi_manual' && !upiAllowed) setMethod(codAllowed ? 'cod' : null);
    else if (!method) setMethod(upiAllowed ? 'upi_manual' : codAllowed ? 'cod' : null);
  }, [method, codAllowed, upiAllowed]);
  // one key per checkout visit: a double tap or a retry never makes two orders
  const [orderKey] = useState(() => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`));

  useEffect(() => void getCustomerApi().then(setApi), []);
  // saved addresses for signed-in shoppers
  useEffect(() => {
    if (!api || !customer) {
      setAddresses(null);
      setChosen('new');
      return;
    }
    api.listAddresses().then((list) => {
      setAddresses(list);
      const def = list.find((a) => a.is_default) ?? list[0];
      setChosen(def ? def.id : 'new');
    }, () => setAddresses([]));
  }, [api, customer]);

  const address: AddressInput | null = useMemo(() => {
    if (chosen !== 'new') return addresses?.find((a) => a.id === chosen) ?? null;
    return draft;
  }, [chosen, addresses, draft]);
  const state = address?.state ?? null;

  const price = useCallback(async (lines: BagLine[], withSeen = true) => {
    setPricing(true);
    setQuoteError('');
    try {
      await idsReady;
      const backend = await getBackend();
      setQuote(await backend.quoteCart(cartItems(lines, withSeen), state, coupon));
    } catch (e) {
      setQuoteError((e as Error).message || 'Could not check prices. Please try again.');
    } finally {
      setPricing(false);
    }
  }, [state, coupon]);
  useEffect(() => {
    if (catalogueReady) void price(bag);
  }, [bag, price, catalogueReady]);

  function changeBag(next: BagLine[]) {
    writeBag(next);
    setBag(next);
  }
  /** Shopper agrees to today's prices: refresh the catalogue so the showroom shows them too. */
  async function acceptPrices() {
    await refreshCatalogue();
    await price(bag, false);
    toast('ok', 'Updated to today’s prices');
  }

  const standaloneQty = (siteId: string) => {
    const uses = bag.filter((l) => (isLook(l) ? l.productIds.includes(siteId) : l.productId === siteId));
    return uses.length === 1 && !isLook(uses[0]) ? uses[0] : null;
  };

  function checkDetails() {
    const e: Record<string, string> = {};
    if (!customer) {
      if (!guest.full_name.trim()) e.guest_name = 'Enter your name';
      if (!EMAIL_RE.test(guest.email.trim())) e.guest_email = 'Enter a valid email';
      if (!PHONE_RE.test(guest.phone.trim())) e.guest_phone = 'Enter a 10-digit mobile number';
    }
    if (chosen === 'new') Object.assign(e, validateAddress(draft));
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function placeOrder() {
    if (!quote || !address) return;
    if (!method) {
      toast('error', 'Choose how you would like to pay');
      return;
    }
    if (!checkDetails()) {
      toast('error', 'Please check the highlighted details');
      return;
    }
    setPlacing(true);
    try {
      const backend = await getBackend();
      const pass = await humanRef.current?.pass() ?? null;
      const contact = customer
        ? { full_name: customer.full_name || address.full_name, email: customer.email, phone: customer.phone || address.phone }
        : { full_name: guest.full_name.trim(), email: guest.email.trim(), phone: guest.phone.trim() };
      const r = await backend.placeOrder({
        items: cartItems(bag, false).map(({ product_id, quantity }) => ({ product_id, quantity })),
        contact, address, expected_total_minor: quote.total_minor, idempotency_key: orderKey, payment_method: method,
        coupon_code: quote.coupon && !quote.coupon.problem ? quote.coupon.code : null, human: pass,
      });
      if (r.ok) {
        if (customer && chosen === 'new' && saveToAccount && api) await api.saveAddress(draft).catch(() => {});
        writeBag([]);
        window.location.hash = `#/order/${r.token}`;
        return;
      }
      if (r.quote) setQuote(r.quote);
      if (r.fields) {
        const mapped: Record<string, string> = {};
        for (const [k, v] of Object.entries(r.fields)) mapped[k.startsWith('address.') ? k.slice(8) : `guest_${k === 'full_name' ? 'name' : k}`] = v;
        setErrors(mapped);
      }
      toast('error', r.message);
    } catch (e) {
      toast('error', (e as Error).message || 'Could not place the order. Please try again.');
    } finally {
      setPlacing(false);
    }
  }

  if (!catalogueReady) return <Shell><p role="status" className="py-20 text-center text-a-muted">Loading your bag…</p></Shell>;
  if (!bag.length) {
    return (
      <Shell>
        <div className="a-card mx-auto max-w-[520px] p-8 text-center">
          <h1 className="font-serif text-[32px]">Your bag is empty</h1>
          <p className="mt-2 text-[14px] text-a-muted">Add pieces from the showroom or the Build Your Look studio, then come back to check out.</p>
          <a href="#/" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-a-accent px-6 text-[14px] text-a-accent-ink">Browse the showroom</a>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="mb-5 font-serif text-[36px] leading-none md:text-[44px]">Checkout</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="grid min-w-0 gap-4">
          <Card title="1. Your details">
            {!ready ? <p className="text-a-muted">Loading…</p> : customer ? (
              <p className="text-[14px]" data-testid="checkout-signed-in">
                {customer.full_name || customer.email}<br /><span className="text-a-muted">{customer.email}</span>
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                <p className="text-[13.5px] text-a-muted md:col-span-2">
                  Checking out as a guest. <a href="#/account" className="text-a-accent underline-offset-4 hover:underline">Sign in</a> to use saved addresses and follow your order.
                </p>
                <TextInput label="Full name" autoComplete="name" value={guest.full_name} error={errors.guest_name} onChange={(e) => setGuest({ ...guest, full_name: e.target.value })} />
                <TextInput label="Email" type="email" autoComplete="email" value={guest.email} error={errors.guest_email} hint="For the order confirmation" onChange={(e) => setGuest({ ...guest, email: e.target.value })} />
                <TextInput label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={guest.phone} error={errors.guest_phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} />
              </div>
            )}
          </Card>

          <Card title="2. Delivery address">
            {addresses && addresses.length > 0 && (
              <fieldset className="mb-4 grid gap-2" aria-label="Saved addresses">
                {addresses.map((a) => (
                  <label key={a.id} className={`flex cursor-pointer gap-3 rounded-2xl border p-3 text-[13.5px] ${chosen === a.id ? 'border-a-accent bg-a-accent-soft' : 'border-a-border'}`}>
                    <input type="radio" name="address" className="mt-1" checked={chosen === a.id} onChange={() => setChosen(a.id)} />
                    <span>
                      <b className="font-medium">{a.label}</b> {a.is_default && <Badge tone="accent">Default</Badge>}<br />
                      <span className="text-a-muted">{a.full_name} · {a.line1}, {a.city}, {a.state} {a.pincode}</span>
                    </span>
                  </label>
                ))}
                <label className={`flex cursor-pointer gap-3 rounded-2xl border p-3 text-[13.5px] ${chosen === 'new' ? 'border-a-accent bg-a-accent-soft' : 'border-a-border'}`}>
                  <input type="radio" name="address" checked={chosen === 'new'} onChange={() => setChosen('new')} /> Use a new address
                </label>
              </fieldset>
            )}
            {chosen === 'new' && (
              <>
                <AddressFields value={draft} errors={errors} onChange={(p) => setDraft({ ...draft, ...p })} showLabel={!!customer} />
                {customer && (
                  <label className="mt-3 flex items-center gap-2 text-[13.5px]">
                    <input type="checkbox" checked={saveToAccount} onChange={(e) => setSaveToAccount(e.target.checked)} /> Save this address to my account
                  </label>
                )}
              </>
            )}
          </Card>

          {payOptions && (payOptions.cod_enabled || payOptions.upi_enabled) && (
            <Card title="3. Payment">
              <fieldset className="grid gap-2" aria-label="How would you like to pay?">
                {payOptions.upi_enabled && (
                  <PayChoice id="upi_manual" checked={method === 'upi_manual'} onChange={() => setMethod('upi_manual')} title="UPI (Google Pay, PhonePe, Paytm, BHIM…)"
                    text="After you place the order you’ll see the store’s UPI ID and a QR code. Your pieces are held while the store checks the payment in its account." />
                )}
                {payOptions.cod_enabled && (
                  <PayChoice id="cod" checked={method === 'cod'} disabled={!codAllowed} onChange={() => setMethod('cod')} title="Cash on delivery"
                    text={codAllowed ? 'Pay in cash when your order is delivered.' : `Not available for orders above ${rupees(payOptions.cod_max_order_minor ?? 0)}.`} />
                )}
              </fieldset>
            </Card>
          )}
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start" aria-labelledby="summary-title">
          <div className="a-card p-5">
            <div className="flex items-center justify-between">
              <h2 id="summary-title" className="font-serif text-[24px]">Order summary</h2>
              <button type="button" onClick={() => price(bag)} className="inline-flex min-h-10 items-center gap-1.5 text-[12.5px] text-a-muted hover:text-a-text" aria-label="Check prices again">
                <RefreshCw size={14} className={pricing ? 'animate-spin' : ''} /> {pricing ? 'Checking…' : 'Live prices'}
              </button>
            </div>
            {quoteError && <p role="alert" className="mt-3 text-[13px] text-a-danger">{quoteError}</p>}
            {!quote ? <p role="status" className="mt-4 text-a-muted">Checking prices and stock…</p> : (
              <Summary quote={quote} minOrder={payOptions?.min_order_minor ?? 0} onAccept={acceptPrices}
                onRemove={(siteId) => changeBag(setPieceQuantity(bag, siteId, 0))}
                onUseAvailable={(siteId, n) => changeBag(setPieceQuantity(bag, siteId, n))}
                canSetQty={(siteId) => !!standaloneQty(siteId)} />
            )}
            {quote && (
              <div className="mt-3 border-t border-a-border pt-3" data-testid="coupon-box">
                {coupon && quote.coupon ? (
                  <div className="flex items-start justify-between gap-2 text-[13px]">
                    <p>
                      Code <b className="font-medium">{quote.coupon.code}</b>
                      {quote.coupon.problem
                        ? <span role="alert" className="block text-a-danger" data-testid="coupon-problem">{COUPON_PROBLEM_TEXT[quote.coupon.problem]}</span>
                        : <span className="block text-a-ok">You save {rupees(quote.coupon.discount_minor)}</span>}
                    </p>
                    <Button tone="ghost" onClick={() => { setCoupon(null); setCouponInput(''); }}>Remove</Button>
                  </div>
                ) : (
                  <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (couponInput.trim()) setCoupon(couponInput.trim().toUpperCase()); }}>
                    <div className="min-w-0 flex-1"><TextInput label="Have a code?" autoCapitalize="characters" autoComplete="off" maxLength={20} value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></div>
                    <Button type="submit" disabled={!couponInput.trim()}>Apply</Button>
                  </form>
                )}
              </div>
            )}
            <HumanCheck ref={humanRef} purpose="order" className="mt-4" />
            <PlaceOrder quote={quote} placing={placing} onPlace={placeOrder} method={method} />
          </div>
          <p className="mt-3 flex items-center gap-1.5 px-1 text-[12px] text-a-muted"><Lock size={12} /> Prices and stock are checked by the store, not by your browser.</p>
        </aside>
      </div>
    </Shell>
  );
}

function Summary({ quote, minOrder, onAccept, onRemove, onUseAvailable, canSetQty }: {
  minOrder: number;
  quote: Quote;
  onAccept: () => void;
  onRemove: (siteId: string) => void;
  onUseAvailable: (siteId: string, n: number) => void;
  canSetQty: (siteId: string) => boolean;
}) {
  const changed = quote.lines.some((l) => l.problem === 'price_changed');
  return (
    <div className="mt-3" data-testid="order-summary">
      <ul className="divide-y divide-a-border">
        {quote.lines.map((l) => <Line key={l.product_id} l={l} onRemove={onRemove} onUseAvailable={onUseAvailable} canSetQty={canSetQty} />)}
      </ul>
      {changed && (
        <div role="alert" className="mt-3 rounded-2xl bg-a-accent-soft p-3 text-[13px]">
          Some prices have changed since you added them.
          <Button tone="primary" className="mt-2 w-full" onClick={onAccept}>Use today’s prices</Button>
        </div>
      )}
      <dl className="mt-4 grid gap-1.5 border-t border-a-border pt-4 text-[14px]">
        <Row label="Subtotal" value={rupees(quote.subtotal_minor)} testid="quote-subtotal" />
        {quote.discount_minor > 0 && <Row label={`Discount${quote.coupon ? ` (${quote.coupon.code})` : ''}`} value={`−${rupees(quote.discount_minor)}`} testid="quote-discount" />}
        <Row label="Delivery" value={quote.shipping_minor == null ? 'Set by the store' : quote.shipping_minor === 0 ? 'Free' : rupees(quote.shipping_minor)} testid="quote-shipping" />
        {quote.tax_minor != null && (quote.tax_included
          ? <Row label="Includes GST" value={rupees(quote.tax_minor)} muted testid="quote-tax" />
          : <Row label="GST" value={rupees(quote.tax_minor)} testid="quote-tax" />)}
        <div className="mt-1 flex items-baseline justify-between border-t border-a-border pt-3">
          <dt className="font-medium">Total</dt>
          <dd className="font-serif text-[28px]" data-testid="quote-total">{rupees(quote.total_minor)}</dd>
        </div>
      </dl>
      {quote.problems.filter((p) => p !== 'line_problems').map((p) => (
        <p key={p} className={`mt-2 text-[13px] ${p === 'below_minimum' ? 'font-medium text-a-warn' : 'text-a-muted'}`} data-testid={`problem-${p}`}>{p === 'below_minimum' && minOrder ? minimumText(minOrder, quote.subtotal_minor - quote.discount_minor) : QUOTE_PROBLEM_TEXT[p]}</p>
      ))}
    </div>
  );
}

function Line({ l, onRemove, onUseAvailable, canSetQty }: { l: QuoteLine; onRemove: (id: string) => void; onUseAvailable: (id: string, n: number) => void; canSetQty: (id: string) => boolean }) {
  const siteId = siteIdOf(l.product_id) ?? l.product_id;
  const p = getProduct(siteId);
  return (
    <li className="flex gap-3 py-3" data-testid="quote-line">
      {p ? <img src={asset(p.thumb)} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : <span className="h-16 w-16 shrink-0 rounded-xl bg-a-raised" />}
      <div className="min-w-0 flex-1 text-[13.5px]">
        <p className="font-medium">{l.name || p?.name || 'Unavailable piece'}</p>
        <p className="text-a-muted">{l.quantity} × {rupees(l.unit_price_minor)}{l.previous_price_minor != null && <> <s className="opacity-70">{rupees(l.previous_price_minor)}</s></>}</p>
        {l.problem && (
          <div className="mt-1">
            <p role="alert" className="text-[12.5px] text-a-danger">{LINE_PROBLEM_TEXT[l.problem]}{l.problem === 'not_enough_stock' && ` Only ${l.available} available.`}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {l.problem === 'not_enough_stock' && l.available > 0 && canSetQty(siteId) && <Button tone="ghost" onClick={() => onUseAvailable(siteId, l.available)}>Use {l.available}</Button>}
              {l.problem !== 'price_changed' && <Button tone="ghost" onClick={() => onRemove(siteId)}>Remove</Button>}
            </div>
          </div>
        )}
      </div>
      <p className="shrink-0 text-[14px] font-medium">{rupees(l.line_total_minor)}</p>
    </li>
  );
}

function Row({ label, value, muted, testid }: { label: string; value: string; muted?: boolean; testid?: string }) {
  return (
    <div className={`flex justify-between ${muted ? 'text-a-muted' : ''}`}>
      <dt>{label}</dt>
      <dd data-testid={testid}>{value}</dd>
    </div>
  );
}

function PayChoice({ id, checked, disabled, onChange, title, text }: { id: string; checked: boolean; disabled?: boolean; onChange: () => void; title: string; text: string }) {
  return (
    <label className={`flex gap-3 rounded-2xl border p-3 text-[13.5px] ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${checked ? 'border-a-accent bg-a-accent-soft' : 'border-a-border'}`}>
      <input type="radio" name="payment" value={id} className="mt-1" checked={checked} disabled={disabled} onChange={onChange} data-testid={`pay-${id}`} />
      <span><b className="font-medium">{title}</b><br /><span className="text-a-muted">{text}</span></span>
    </label>
  );
}

function PlaceOrder({ quote, placing, onPlace, method }: { quote: Quote | null; placing: boolean; onPlace: () => void; method: 'cod' | 'upi_manual' | null }) {
  const site = useSiteSettings();
  const closed = !quote || quote.problems.includes('ordering_closed') || quote.problems.includes('shipping_not_set');
  if (closed) {
    // ordering is not open: offer a WhatsApp enquiry with the pieces only (no personal details), when the store has published its number
    const waNumber = storeWhatsApp(site.content);
    const wa = waNumber && quote
      ? chatLink(waNumber, (`Hello ${site.name}, I would like to enquire about:\n${quote.lines.filter((l) => l.name).map((l) => `${l.quantity} × ${l.name} (${l.sku})`).join('\n')}`))
      : null;
    return (
      <div className="mt-5">
        <button type="button" disabled className="min-h-12 w-full cursor-not-allowed rounded-full bg-a-border text-[14px] text-a-muted">Online ordering opens soon</button>
        {wa && <a href={wa} target="_blank" rel="noreferrer" className="mt-2 flex min-h-11 w-full items-center justify-center rounded-full border border-a-border text-[14px] hover:border-a-accent">Enquire on WhatsApp</a>}
        <p className="mt-2 text-[12px] text-a-muted">An enquiry is not an order; the store will reply to confirm availability.</p>
      </div>
    );
  }
  return (
    <div className="mt-5">
      <Button tone="primary" className="w-full" busy={placing} disabled={!quote.can_checkout} onClick={onPlace} data-testid="place-order">Place order · {rupees(quote.total_minor)}</Button>
      {!quote.can_checkout
        ? <p className="mt-2 text-[12px] text-a-muted">{quote.problems.length === 1 && quote.problems[0] === 'below_minimum' ? 'Add more to your bag to reach the minimum order.' : 'Fix the items marked above to continue.'}</p>
        : <p className="mt-2 text-[12px] text-a-muted">{method === 'cod'
            ? 'You pay in cash on delivery. Nothing is charged on this page.'
            : 'Next you’ll see how to pay by UPI. Nothing is charged on this page; your pieces are held while you pay.'}</p>}
    </div>
  );
}
