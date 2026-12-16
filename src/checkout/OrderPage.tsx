import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { getBackend } from '../api';
import { Badge } from '../admin/ui';
import { getProduct } from '../data/catalog';
import { siteIdOf } from '../data/live';
import { istDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '../domain/orders';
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
        <a href="#/" className="inline-flex min-h-11 items-center gap-2 text-[13.5px] text-a-muted hover:text-a-text"><ArrowLeft size={16} /> Back to the showroom</a>
        <span className="font-serif text-[22px]">{site.name}</span>
      </div>
      {order === undefined && <p role="status" className="py-20 text-center text-a-muted">Loading your order…</p>}
      {order === null && (
        <div className="a-card mx-auto max-w-[520px] p-8 text-center">
          <h1 className="font-serif text-[30px]">Order not found</h1>
          <p className="mt-2 text-[14px] text-a-muted">Please use the full link from your order confirmation, or sign in to see your orders.</p>
        </div>
      )}
      {order && <Order o={order} />}
    </div>
  );
}

function Order({ o }: { o: OrderView }) {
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
        {o.status === 'pending_payment' && (
          <p className="mt-4 rounded-2xl bg-a-accent-soft p-3 text-[13.5px]" data-testid="payment-note">
            Your pieces are held for you{o.reservation_expires_at ? ` until ${istDateTime(o.reservation_expires_at)} IST` : ''}. The store will contact you on {o.contact.phone} or {o.contact.email} to arrange payment.
            Please keep this page's link: it is the way to come back to your order.
          </p>
        )}
      </header>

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
                  <p className="font-medium">{e.to_status ? ORDER_STATUS_LABEL[e.to_status] : 'Note'}</p>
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
