import { prepareImage } from '../utils/prepareImage';
import { useEffect, useRef, useState } from 'react';
import { PushToggle } from '../notify/PushToggle';
import { HumanCheck } from '../security/HumanCheck';
import type { HumanCheckHandle } from '../security/HumanCheck';
import type { ReactNode } from 'react';
import { ArrowLeft, CheckCircle2, Clock, MessageCircle } from 'lucide-react';
import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { getBackend } from '../api';
import { Badge } from '../admin/ui';
import { getProduct } from '../data/catalog';
import { siteIdOf } from '../data/live';
import { istDateTime, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_REF_RE, PAYMENT_STATUS_LABEL, isAppleMobile, upiAppLinks, upiLink } from '../domain/orders';
import type { ReturnInfo, ReturnReason } from '../domain/returns';
import { RETURN_REASONS, RETURN_STATUS_LABEL, validateReturnRequest } from '../domain/returns';
import { Button, TextInput, useToast } from '../admin/ui';
import QRCode from 'qrcode';
import { Copy } from 'lucide-react';
import type { OrderStatus, OrderView } from '../domain/orders';
import { useSiteSettings } from '../state/siteSettings';
import { asset, formatPrice } from '../utils/format';

const rupees = (minor: number) => formatPrice(minor / 100);
export const STATUS_TONE: Record<OrderStatus, 'neutral' | 'ok' | 'warn' | 'danger' | 'accent'> = {
  pending_payment: 'warn', confirmed: 'accent', packed: 'accent', shipped: 'accent', delivered: 'ok', cancelled: 'danger',
};

/** The order page a shopper reaches from the confirmation link (works for guests and customers). */
export function OrderPage({ token }: { token: string }) {
  const site = useSiteSettings();
  const [order, setOrder] = useState<OrderView | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void getBackend().then((b) => b.getOrder(token)).then((o) => alive && setOrder(o), () => alive && setOrder(null));
    return () => {
      alive = false;
    };
  }, [token]);

  return (
    <div className="mx-auto w-full max-w-[880px] px-4 pt-5 pb-16 md:px-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <a href="#/" className="inline-flex min-h-11 items-center gap-2 text-[13.5px] text-a-muted hover:text-a-text"><ArrowLeft size={16} /> Back to the shop</a>
        <span className="font-serif text-[22px]">{site.name}</span>
      </div>
      {order === undefined && <p role="status" className="py-20 text-center text-a-muted">Loading your order…</p>}
      {order === null && (
        <div className="a-card mx-auto max-w-[520px] p-8 text-center">
          <h1 className="font-serif text-[30px]">Order not found</h1>
          <p className="mt-2 text-[14px] text-a-muted">Please use the full link from your order confirmation, or sign in to see your orders.</p>
        </div>
      )}
      {order && <Order o={order} reload={() => void getBackend().then((b) => b.getOrder(token)).then(setOrder)} />}
      {order && <OrderHelp orderNumber={order.order_number} />}
    </div>
  );
}

function Order({ o, reload }: { o: OrderView; reload: () => void }) {
  const justPlaced = o.status === 'pending_payment' && o.events.length === 1;
  return (
    <article data-testid="order-page">
      <header className="a-card p-6">
        <p className="flex items-center gap-2 text-[13px] text-a-muted">
          {o.status === 'cancelled' ? null : justPlaced ? <CheckCircle2 size={16} className="text-a-ok" /> : <Clock size={16} />}
          {justPlaced ? 'Thank you, your order is placed' : 'Order'}
        </p>
        <h1 className="mt-1 font-serif text-[34px] leading-tight" data-testid="order-number">{o.order_number}</h1>
        <p className="mt-1 text-[13.5px] text-a-muted">Placed {istDateTime(o.placed_at)} IST</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
          <Badge tone={o.payment_status === 'paid' ? 'ok' : 'neutral'}>{PAYMENT_STATUS_LABEL[o.payment_status]}</Badge>
        </div>
        <p className="mt-3 text-[12.5px] text-a-muted">Please keep this page’s link: it is the way to come back to your order.</p>
      </header>

      <Payment o={o} onChanged={reload} />
      {o.shipment && <ShipmentCard s={o.shipment} delivered={o.status === 'delivered'} />}
      {o.payment_status === 'paid' && <InvoiceLink token={o.token} />}
      {!['delivered', 'cancelled', 'expired'].includes(o.status) && <PushToggle orderToken={o.token} label="Get updates for this order on this device" className="mt-4" />}
      {(o.status === 'delivered' || o.payment_status === 'refunded') && <ReturnCard token={o.token} onChanged={reload} />}

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
        <section className="a-card p-5" aria-labelledby="items-title">
          <h2 id="items-title" className="font-serif text-[22px]">Pieces</h2>
          <ul className="mt-2 divide-y divide-a-border">
            {o.items.map((i) => {
              const p = i.product_id ? getProduct(siteIdOf(i.product_id) ?? '') : undefined;
              return (
                <li key={`${i.sku}-${i.name}`} className="flex gap-3 py-3 text-[13.5px]">
                  {p ? <img src={asset(p.thumb)} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <span className="h-14 w-14 rounded-xl bg-a-raised" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{i.name}</p>
                    <p className="text-a-muted">{i.sku} · {i.quantity} × {rupees(i.unit_price_minor)}</p>
                  </div>
                  <p className="font-medium">{rupees(i.line_total_minor)}</p>
                </li>
              );
            })}
          </ul>
          <dl className="mt-3 grid gap-1 border-t border-a-border pt-3 text-[14px]">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{rupees(o.subtotal_minor)}</dd></div>
            {o.discount_minor > 0 && <div className="flex justify-between"><dt>Discount{o.coupon_code ? ` (${o.coupon_code})` : ''}</dt><dd>−{rupees(o.discount_minor)}</dd></div>}
            <div className="flex justify-between"><dt>Delivery</dt><dd>{o.shipping_minor ? rupees(o.shipping_minor) : 'Free'}</dd></div>
            {o.tax_minor != null && <div className={`flex justify-between ${o.tax_included ? 'text-a-muted' : ''}`}><dt>{o.tax_included ? 'Includes GST' : 'GST'}</dt><dd>{rupees(o.tax_minor)}</dd></div>}
            <div className="mt-1 flex items-baseline justify-between border-t border-a-border pt-2"><dt className="font-medium">Total</dt><dd className="font-serif text-[24px]" data-testid="order-total">{rupees(o.total_minor)}</dd></div>
          </dl>
        </section>

        <div className="grid content-start gap-4">
          <section className="a-card p-5 text-[13.5px]" aria-labelledby="ship-title">
            <h2 id="ship-title" className="font-serif text-[20px]">Delivery to</h2>
            <p className="mt-1 leading-relaxed">
              {o.address.full_name}<br />{o.address.line1}{o.address.line2 ? `, ${o.address.line2}` : ''}<br />
              {o.address.city}{o.address.district ? `, ${o.address.district}` : ''}<br />{o.address.state} {o.address.pincode}<br />
              <span className="text-a-muted">{o.address.phone}</span>
            </p>
          </section>
          <section className="a-card p-5 text-[13.5px]" aria-labelledby="history-title">
            <h2 id="history-title" className="font-serif text-[20px]">History</h2>
            <ol className="mt-2 grid gap-2" data-testid="order-history">
              {o.events.map((e, i) => (
                <li key={i}>
                  <p className="font-medium">{e.to_status ? ORDER_STATUS_LABEL[e.to_status] : e.kind === 'payment' ? 'Payment' : e.kind === 'shipping' ? 'Delivery update' : 'Note'}</p>
                  <p className="text-[12.5px] text-a-muted">{istDateTime(e.at)} IST{e.note && e.note !== 'Order placed' ? ` · ${e.note}` : ''}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </article>
  );
}

/** How to pay, or where the payment stands. Nothing here marks an order as paid: only the store does, after checking its account. */
function Payment({ o, onChanged }: { o: OrderView; onChanged: () => void }) {
  if (o.status === 'cancelled') return null;
  const box = (children: ReactNode, testid = 'payment-box') => <section className="a-card mt-4 p-5 text-[13.5px]" data-testid={testid}>{children}</section>;
  if (o.payment_status === 'paid') {
    return box(<p><b className="font-medium">Paid</b>{o.paid_at ? ` · confirmed by the store on ${istDateTime(o.paid_at)} IST` : ''}{o.payment_method ? ` · ${PAYMENT_METHOD_LABEL[o.payment_method]}` : ''}</p>);
  }
  if (o.payment_method === 'cod') {
    return box(<p><b className="font-medium">Cash on delivery.</b> Please keep {rupees(o.total_minor)} ready when your order arrives. Your pieces are set aside for you.</p>);
  }
  if (o.payment_method === 'upi_manual' && o.payment_status === 'pending_verification') {
    return box(<p><b className="font-medium">Thank you. The store is checking its account.</b> You sent reference {o.payment_reference}. Your order is confirmed once the store sees the money; you don’t need to do anything else.</p>);
  }
  if (o.payment_method === 'upi_manual' && o.pay_to) return <UpiPay o={o} payTo={o.pay_to} onChanged={onChanged} />;
  return null;
}

function UpiPay({ o, payTo, onChanged }: { o: OrderView; payTo: { upi_id: string; payee_name: string }; onChanged: () => void }) {
  const toast = useToast();
  const link = upiLink(payTo, o.total_minor, o.order_number);
  const apple = isAppleMobile();
  const [qr, setQr] = useState('');
  const [ref, setRef] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => void QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr, () => setQr('')), [link]);

  async function send() {
    const r = ref.trim();
    if (!PAYMENT_REF_RE.test(r)) {
      setError('Enter the UPI reference (UTR), usually 12 digits, from your UPI app');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const backend = await getBackend();
      // a phone photo can be many MB: send a smaller copy (the screenshot stays readable)
      const small = file ? await prepareImage(file, 'proof').then((p) => new File([p.blob], 'payment.webp', { type: p.type })) : file;
      await backend.submitPaymentProof(o.token, r, small);
      toast('ok', 'Payment details sent');
      onChanged();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="a-card mt-4 p-5 text-[13.5px]" data-testid="upi-pay" aria-labelledby="pay-title">
      <h2 id="pay-title" className="font-serif text-[24px]">Pay {rupees(o.total_minor)} by UPI</h2>
      {o.payment_note && <p role="alert" className="mt-2 rounded-2xl bg-a-danger/10 p-3 text-a-danger">The store could not find your payment: {o.payment_note}. Please check and send the details again.</p>}
      <p className="mt-1 text-a-muted">Your pieces are held{o.reservation_expires_at ? ` until ${istDateTime(o.reservation_expires_at)} IST` : ''}. After that the order is cancelled if no payment details have been sent.</p>
      <div className="mt-4 grid items-start gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
        {qr ? <img src={qr} alt={`UPI QR code to pay ${rupees(o.total_minor)} to ${payTo.upi_id}`} className="h-[220px] w-[220px] rounded-xl border border-a-border bg-white" data-testid="upi-qr" /> : <span />}
        <div className="grid gap-3">
          {apple ? (
            <div className="grid gap-2" data-testid="upi-apps">
              <p className="font-medium">Pay with</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {upiAppLinks(link).map((a) => (
                  <a key={a.app} href={a.href} className="inline-flex min-h-12 items-center justify-center rounded-full bg-a-accent px-4 text-[14px] font-medium text-a-accent-ink" data-testid="upi-app">{a.app}</a>
                ))}
                <a href={link} className="inline-flex min-h-12 items-center justify-center rounded-full border border-a-border px-4 text-[14px] font-medium" data-testid="upi-link">Other UPI app</a>
              </div>
              <p className="text-[12px] text-a-muted">Tap the app you use. If it does not open, or says a limit is exceeded, scan the QR code from that app or pay to the UPI ID below.</p>
            </div>
          ) : (
            <div className="grid gap-1.5">
              <a href={link} className="inline-flex min-h-12 items-center justify-center rounded-full bg-a-accent px-6 text-[14px] font-medium text-a-accent-ink md:justify-self-start" data-testid="upi-link">Pay with a UPI app</a>
              <p className="text-[12px] text-a-muted">Your phone shows the UPI apps you have (Google Pay, PhonePe, Paytm…). Pick one. If the app says a limit is exceeded, scan the QR code from that app or pay to the UPI ID below.</p>
            </div>
          )}
          <p>
            Or pay to UPI ID <b className="font-medium" data-testid="upi-id">{payTo.upi_id}</b>
            <button type="button" className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full align-middle hover:bg-a-accent-soft" aria-label="Copy UPI ID"
              onClick={() => navigator.clipboard?.writeText(payTo.upi_id).then(() => toast('ok', 'UPI ID copied'), () => {})}><Copy size={15} /></button>
            {payTo.payee_name && <><br /><span className="text-a-muted">Name shown in your app: {payTo.payee_name}</span></>}
            <br /><span className="text-a-muted">Write {o.order_number} in the payment note.</span>
          </p>
        </div>
      </div>
      <div className="mt-5 grid gap-3 border-t border-a-border pt-4">
        <h3 className="font-medium">After paying</h3>
        <TextInput label="UPI transaction reference (UTR)" inputMode="text" autoComplete="off" value={ref} error={error} maxLength={40}
          hint="Find it in your UPI app under this payment (usually 12 digits)." onChange={(e) => setRef(e.target.value.replace(/\s/g, ''))} />
        <label className="grid gap-1 text-[13px]">
          <span>Payment screenshot (optional)</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-[13px]" />
        </label>
        <p className="text-[12.5px] text-a-muted">The store confirms your order only after it sees the money in its account. A screenshot or reference helps them find it, but is not proof of payment by itself.</p>
        <Button tone="primary" className="md:justify-self-start" busy={busy} onClick={send} data-testid="send-payment">I have paid · send details</Button>
      </div>
    </section>
  );
}

/** WhatsApp click-to-chat with the order number only: no personal details travel in the link, and nothing is sent
 *  until the shopper presses send in their own WhatsApp. The store replies from its WhatsApp Business app. */
function OrderHelp({ orderNumber }: { orderNumber: string }) {
  const site = useSiteSettings();
  const number = storeWhatsApp(site.content);
  if (!number) return null;
  const href = chatLink(number, `Hello ${site.name}, I have a question about my order ${orderNumber}.`);
  return (
    <section className="a-card mt-4 flex flex-col items-center gap-2 p-5 text-center text-[13.5px]" aria-label="Help with this order">
      <p>Questions or want an update on this order?</p>
      <a href={href} target="_blank" rel="noreferrer" data-testid="order-whatsapp"
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-a-accent px-5 font-medium text-a-accent-ink hover:opacity-90">
        <MessageCircle size={16} aria-hidden="true" /> Message the store on WhatsApp
      </a>
      <p className="text-[12px] text-a-muted">Opens your WhatsApp with the order number filled in. You can edit it before sending.</p>
    </section>
  );
}

/** Courier details as the store entered them. The website does not track parcels by itself. */
function ShipmentCard({ s, delivered }: { s: NonNullable<OrderView['shipment']>; delivered: boolean }) {
  const toast = useToast();
  const date = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <section className="a-card mt-4 p-5 text-[13.5px]" data-testid="shipment-card" aria-labelledby="ship-title2">
      <h2 id="ship-title2" className="font-serif text-[22px]">{delivered ? 'Delivered' : 'On its way'}</h2>
      <p className="mt-1">
        Courier: <b className="font-medium">{s.courier}</b>
        {s.tracking_number && <>
          <br />Tracking number: <b className="font-medium" data-testid="tracking-number">{s.tracking_number}</b>
          <button type="button" className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full align-middle hover:bg-a-accent-soft" aria-label="Copy tracking number"
            onClick={() => navigator.clipboard?.writeText(s.tracking_number).then(() => toast('ok', 'Tracking number copied'), () => {})}><Copy size={15} /></button>
        </>}
        {!delivered && s.expected_delivery && <><br />Expected by {date(s.expected_delivery)}</>}
        {s.delivered_at && <><br />Delivered on {istDateTime(s.delivered_at)} IST</>}
      </p>
      {s.tracking_url && !delivered && (
        <a href={s.tracking_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full border border-a-border px-5 hover:border-a-accent" data-testid="tracking-link">Track on the courier’s website</a>
      )}
      <p className="mt-2 text-[12px] text-a-muted">Updates below come from the store. For the courier’s latest scan, use their website.</p>
    </section>
  );
}

function InvoiceLink({ token }: { token: string }) {
  const [num, setNum] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void getBackend().then((b) => b.getInvoice(token)).then((i) => alive && setNum(i?.number ?? null), () => {});
    return () => { alive = false; };
  }, [token]);
  if (!num) return null;
  return (
    <a href={`#/invoice/${token}`} className="a-card mt-4 flex min-h-14 items-center justify-between gap-3 p-5 text-[14px]" data-testid="invoice-link">
      <span>Invoice <b className="font-medium">{num}</b></span>
      <span className="text-a-accent">View / download →</span>
    </a>
  );
}

const RETURN_TEXT: Record<string, string> = {
  off: 'Returns are not offered online. Please contact the shop if something is wrong.',
  window_closed: 'The return period for this order has ended. Please contact the shop if something is wrong.',
};

function ReturnCard({ token, onChanged }: { token: string; onChanged: () => void }) {
  const toast = useToast();
  const [info, setInfo] = useState<ReturnInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason | ''>('');
  const [details, setDetails] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const humanRef = useRef<HumanCheckHandle>(null);
  const load = () => void getBackend().then((b) => b.getReturnInfo(token)).then(setInfo, () => {});
  useEffect(load, [token]);
  if (!info || info.availability === 'not_delivered') return null;

  async function send() {
    if (!info) return;
    const input = { items: Object.entries(qty).filter(([, n]) => n > 0).map(([item_id, quantity]) => ({ item_id, quantity })), reason: reason as ReturnReason, details };
    const e = validateReturnRequest(input, info.items);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const human = await humanRef.current?.pass() ?? null;
      await (await getBackend()).requestReturn(token, { ...input, human });
      toast('ok', 'Return requested');
      setOpen(false);
      load();
      onChanged();
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const r = info.request;
  return (
    <section className="a-card mt-4 p-5 text-[13.5px]" data-testid="return-card" aria-labelledby="return-title">
      <h2 id="return-title" className="font-serif text-[22px]">Returns</h2>
      {r ? (
        <div className="mt-1" data-testid="return-status">
          <p><b className="font-medium">{RETURN_STATUS_LABEL[r.status]}</b> · {r.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
          {r.staff_note && <p className="mt-1 text-a-muted">Note from the shop: {r.staff_note}</p>}
          {r.status === 'refunded' && r.refund_minor != null && <p className="mt-1">Refund of {rupees(r.refund_minor)} sent{r.refunded_at ? ` on ${istDateTime(r.refunded_at)}` : ''}.</p>}
        </div>
      ) : info.availability !== 'available' ? (
        <p className="mt-1 text-a-muted">{RETURN_TEXT[info.availability]}</p>
      ) : !open ? (
        <>
          <p className="mt-1">You can ask for a return until <b className="font-medium">{info.deadline ? istDateTime(info.deadline) : ''}</b>.</p>
          {info.policy_text && <p className="mt-1 whitespace-pre-line text-a-muted">{info.policy_text}</p>}
          <Button className="mt-3" onClick={() => setOpen(true)}>Request a return</Button>
        </>
      ) : (
        <form className="mt-2 grid gap-3" onSubmit={(e) => { e.preventDefault(); void send(); }} data-testid="return-form">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-a-muted">Which pieces?</legend>
            {info.items.map((it) => (
              <label key={it.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-a-border px-3">
                <span>{it.name}</span>
                <select aria-label={`How many ${it.name}`} className="min-h-9 rounded-lg border border-a-border bg-transparent px-2" value={qty[it.id] ?? 0}
                  onChange={(e) => setQty({ ...qty, [it.id]: Number(e.target.value) })}>
                  {Array.from({ length: it.quantity + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            ))}
            {errors.items && <p className="text-a-danger" role="alert">{errors.items}</p>}
          </fieldset>
          <label className="grid gap-1">Reason
            <select className="min-h-11 rounded-xl border border-a-border bg-transparent px-3" value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)}>
              <option value="">Choose…</option>
              {Object.entries(RETURN_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {errors.reason && <span className="text-a-danger">{errors.reason}</span>}
          </label>
          <TextInput label="Anything else? (optional)" maxLength={500} value={details} error={errors.details} onChange={(e) => setDetails(e.target.value)} />
          {errors.form && <p className="text-a-danger" role="alert">{errors.form}</p>}
          <HumanCheck ref={humanRef} purpose="return" />
          <div className="flex gap-2">
            <Button type="submit" tone="primary" busy={busy}>Send request</Button>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
          </div>
          <p className="text-[12px] text-a-muted">The shop will reply here. Please don’t send anything back until the return is approved.</p>
        </form>
      )}
    </section>
  );
}
