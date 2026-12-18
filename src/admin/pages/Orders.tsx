import { useState } from 'react';
import { PushToggle } from '../../notify/PushToggle';
import { Search } from 'lucide-react';
import type { AdminOrderRow, OrderQuery } from '../../api';
import { istDateTime, NEXT_STATUS, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from '../../domain/orders';
import type { AdminOrder, OrderStatus } from '../../domain/orders';
import { STATUS_TONE } from '../../checkout/OrderPage';
import { OrderMessages } from './Messages';
import { TRACKING_KIND_LABEL } from '../../domain/shipping';
import type { Courier, TrackingKind } from '../../domain/shipping';
import { useApi, useSession } from '../session';
import { Badge, Button, Empty, ErrorNote, Modal, PageHeader, Pagination, Select, TableSkeleton, TextArea, TextInput, rupees, useLoad, useToast } from '../ui';

const PAGE = 20;
const FILTERS: { value: OrderQuery['status'] | ''; label: string }[] = [
  { value: 'open', label: 'Open orders' },
  { value: 'pending_payment', label: ORDER_STATUS_LABEL.pending_payment },
  { value: 'confirmed', label: ORDER_STATUS_LABEL.confirmed },
  { value: 'packed', label: ORDER_STATUS_LABEL.packed },
  { value: 'shipped', label: ORDER_STATUS_LABEL.shipped },
  { value: 'delivered', label: ORDER_STATUS_LABEL.delivered },
  { value: 'cancelled', label: ORDER_STATUS_LABEL.cancelled },
  { value: '', label: 'All orders' },
];
const ACTION_LABEL: Partial<Record<OrderStatus, string>> = { confirmed: 'Confirm order', packed: 'Mark packed', shipped: 'Mark shipped', delivered: 'Mark delivered', cancelled: 'Cancel order' };

export default function Orders() {
  const api = useApi();
  const [status, setStatus] = useState<OrderQuery['status'] | ''>('open');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useLoad(() => api.listOrders({ status: status || undefined, search, page, pageSize: PAGE }), [status, search, page]);

  return (
    <>
      <PageHeader title="Orders" sub="Every order placed on the website. Prices and stock were checked by the database when the order was placed. Times are in IST." actions={<PushToggle label="New-order alerts on this device" />} />
      <div className="mb-4 grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)]">
        <Select label="Show" value={status} onChange={(e) => { setStatus(e.target.value as OrderQuery['status'] | ''); setPage(1); }}>
          {FILTERS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
        </Select>
        <div className="relative">
          <TextInput label="Search" placeholder="Order number, name or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <Search size={15} className="pointer-events-none absolute right-3 bottom-3.5 text-a-muted" aria-hidden="true" />
        </div>
      </div>
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data ? <TableSkeleton /> : !list.data.rows.length ? (
        <Empty title="No orders here">{status === 'open' ? 'New orders appear here as soon as they are placed.' : 'Try another filter.'}</Empty>
      ) : (
        <>
          <div className="a-card overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13.5px]" data-testid="orders-table">
              <thead className="text-[12px] tracking-wide text-a-muted uppercase">
                <tr className="border-b border-a-border"><th className="p-3">Order</th><th className="p-3">Placed</th><th className="p-3">Customer</th><th className="p-3">Pieces</th><th className="p-3 text-right">Total</th><th className="p-3">Status</th><th className="p-3">Payment</th></tr>
              </thead>
              <tbody>
                {list.data.rows.map((o: AdminOrderRow) => (
                  <tr key={o.id} className="cursor-pointer border-b border-a-border last:border-0 hover:bg-a-raised" onClick={() => setOpenId(o.id)}>
                    <td className="p-3"><button type="button" className="font-medium text-a-accent" onClick={() => setOpenId(o.id)}>{o.order_number}</button></td>
                    <td className="p-3 whitespace-nowrap">{istDateTime(o.placed_at)}</td>
                    <td className="p-3">{o.contact_name}<span className="block text-[12px] text-a-muted">{o.contact_email}</span></td>
                    <td className="p-3">{o.items}</td>
                    <td className="p-3 text-right whitespace-nowrap">{rupees(o.total_minor)}</td>
                    <td className="p-3"><Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge></td>
                    <td className="p-3"><Badge tone={o.payment_status === 'paid' ? 'ok' : 'neutral'}>{PAYMENT_STATUS_LABEL[o.payment_status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE} total={list.data.total} onPage={setPage} />
        </>
      )}
      {openId && <OrderDetail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />}
    </>
  );
}

function OrderDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const order = useLoad(() => api.getAdminOrder(id), [id]);
  const settings = useLoad(() => api.getCheckoutSettings(), []);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<OrderStatus | null>(null);
  const [noteError, setNoteError] = useState('');
  const o: AdminOrder | null = order.data;

  async function move(to: OrderStatus) {
    if (!o) return;
    if (to === 'cancelled' && note.trim().length < 3) {
      setNoteError('Write the reason for cancelling (the customer sees it)');
      return;
    }
    setBusy(to);
    setNoteError('');
    try {
      await api.setOrderStatus(o.id, to, note.trim());
      toast('ok', `${o.order_number}: ${ORDER_STATUS_LABEL[to]}`);
      setNote('');
      order.reload();
      onChanged();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal wide open title={o ? `Order ${o.order_number}` : 'Order'} onClose={onClose}>
      {order.error ? <ErrorNote message={order.error} onRetry={order.reload} /> : !o ? <TableSkeleton rows={4} /> : (
        <div className="grid gap-5 text-[13.5px]" data-testid="order-detail">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
            <Badge tone={o.payment_status === 'paid' ? 'ok' : 'neutral'}>{PAYMENT_STATUS_LABEL[o.payment_status]}</Badge>
            <span className="text-a-muted">Placed {istDateTime(o.placed_at)} IST{o.user_id ? ' · customer account' : ' · guest'}</span>
          </div>
          {o.status === 'pending_payment' && o.reservation_expires_at && (
            <p className="rounded-2xl bg-a-accent-soft p-3">Pieces are held until {istDateTime(o.reservation_expires_at)} IST. If payment is not confirmed by then, the order is cancelled and the pieces go back on sale.</p>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <section>
              <h3 className="mb-1 font-medium">Customer</h3>
              <p>{o.contact.full_name}<br /><a className="text-a-accent" href={`mailto:${o.contact.email}`}>{o.contact.email}</a><br /><a className="text-a-accent" href={`tel:${o.contact.phone.replace(/\s/g, '')}`}>{o.contact.phone}</a></p>
            </section>
            <section>
              <h3 className="mb-1 font-medium">Deliver to</h3>
              <p className="leading-relaxed">{o.address.full_name} · {o.address.phone}<br />{o.address.line1}{o.address.line2 ? `, ${o.address.line2}` : ''}{o.address.landmark ? ` (near ${o.address.landmark})` : ''}<br />{o.address.city}{o.address.district ? `, ${o.address.district}` : ''}, {o.address.state} {o.address.pincode}</p>
            </section>
          </div>
          <section>
            <h3 className="mb-1 font-medium">Pieces</h3>
            <ul className="divide-y divide-a-border rounded-2xl border border-a-border">
              {o.items.map((i) => (
                <li key={`${i.sku}-${i.name}`} className="flex justify-between gap-3 p-3"><span>{i.name}<span className="block text-[12px] text-a-muted">{i.sku} · {i.quantity} × {rupees(i.unit_price_minor)}</span></span><span className="font-medium">{rupees(i.line_total_minor)}</span></li>
              ))}
            </ul>
            <dl className="mt-2 grid gap-1">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{rupees(o.subtotal_minor)}</dd></div>
              {o.discount_minor > 0 && <div className="flex justify-between"><dt>Discount{o.coupon_code ? ` (${o.coupon_code})` : ''}</dt><dd>−{rupees(o.discount_minor)}</dd></div>}
              <div className="flex justify-between"><dt>Delivery</dt><dd>{o.shipping_minor ? rupees(o.shipping_minor) : 'Free'}</dd></div>
              {o.tax_minor != null && <div className="flex justify-between text-a-muted"><dt>{o.tax_included ? 'Includes GST' : 'GST'}</dt><dd>{rupees(o.tax_minor)}</dd></div>}
              <div className="flex justify-between font-medium"><dt>Total</dt><dd>{rupees(o.total_minor)}</dd></div>
            </dl>
          </section>
          <PaymentPanel o={o} onChanged={() => { order.reload(); onChanged(); }} />
          <ShippingPanel o={o} onChanged={() => { order.reload(); onChanged(); }} />
          <InvoicePanel o={o} onChanged={order.reload} />
          <OrderMessages order={o} siteUrl={settings.data?.site_url ?? null} onChanged={order.reload} />
          <section>
            <h3 className="mb-1 font-medium">History</h3>
            <ol className="grid gap-1.5">
              {o.events.map((e, i) => <li key={i}><b className="font-medium">{e.to_status ? ORDER_STATUS_LABEL[e.to_status] : 'Note'}</b> <span className="text-a-muted">· {istDateTime(e.at)}{e.note ? ` · ${e.note}` : ''}</span></li>)}
            </ol>
          </section>
          {can('orders.manage') && NEXT_STATUS[o.status].length > 0 && (
            <section className="rounded-2xl border border-a-border p-4">
              <h3 className="mb-2 font-medium">Next step</h3>
              <TextArea label="Note (optional; required to cancel)" rows={2} maxLength={500} value={note} error={noteError} onChange={(e) => setNote(e.target.value)}
                hint="The customer sees this note on their order page." />
              <div className="mt-3 flex flex-wrap gap-2">
                {NEXT_STATUS[o.status].filter((to) => to !== 'shipped').map((to) => (
                  <Button key={to} tone={to === 'cancelled' ? 'danger' : 'primary'} busy={busy === to} disabled={!!busy} onClick={() => move(to)}>{ACTION_LABEL[to]}</Button>
                ))}
              </div>
              {o.status === 'pending_payment' && <p className="mt-2 text-[12.5px] text-a-muted">Confirm only after you have arranged payment with the customer. Marking an order as paid comes with the payment options.</p>}
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Payment: what the shopper sent, and the owner's check. A screenshot or reference is never proof by itself. */
function PaymentPanel({ o, onChanged }: { o: AdminOrder; onChanged: () => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const [proof, setProof] = useState('');
  const [ref, setRef] = useState(o.payment_reference ?? '');
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'paid' | 'reject' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const cod = o.payment_method === 'cod';
  const canConfirm = can('payments.confirm') && o.status !== 'cancelled' && ['unpaid', 'pending_verification'].includes(o.payment_status)
    && (!cod || ['shipped', 'delivered'].includes(o.status)) && o.payment_method !== 'razorpay';

  async function confirm() {
    const e: Record<string, string> = {};
    if (!checked) e.checked = 'Tick this only after you have seen the money in your account';
    if (!cod && !/^[A-Za-z0-9-]{6,40}$/.test(ref.trim())) e.ref = 'Enter the reference from your bank or UPI app';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy('paid');
    try {
      await api.confirmPayment(o.id, ref.trim(), checked, note.trim());
      toast('ok', `${o.order_number}: marked paid`);
      onChanged();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function reject() {
    if (reason.trim().length < 3) {
      setErrors({ reason: 'Write a short reason the customer will see' });
      return;
    }
    setBusy('reject');
    try {
      await api.rejectPayment(o.id, reason.trim());
      toast('ok', 'Sent back to the customer');
      onChanged();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-2xl border border-a-border p-4" data-testid="payment-panel">
      <h3 className="mb-1 font-medium">Payment</h3>
      <p>
        {o.payment_method ? PAYMENT_METHOD_LABEL[o.payment_method] : 'Not chosen'} · <Badge tone={o.payment_status === 'paid' ? 'ok' : o.payment_status === 'pending_verification' ? 'warn' : 'neutral'}>{PAYMENT_STATUS_LABEL[o.payment_status]}</Badge>
        {o.paid_at && <span className="text-a-muted"> · {istDateTime(o.paid_at)}</span>}
      </p>
      {o.payment_reference && <p className="mt-1">Reference: <b className="font-medium">{o.payment_reference}</b>{o.payment_submitted_at && <span className="text-a-muted"> · sent by the customer {istDateTime(o.payment_submitted_at)}</span>}</p>}
      {o.payment_note && <p className="mt-1 text-a-muted">Note: {o.payment_note}</p>}
      {o.payment_proof_path && can('orders.manage') && (
        <div className="mt-2">
          {proof ? <img src={proof} alt="Payment screenshot sent by the customer" className="max-h-80 rounded-xl border border-a-border" />
            : <Button tone="ghost" onClick={() => api.paymentProofUrl(o.payment_proof_path!).then(setProof, (e: Error) => toast('error', e.message))}>Show the customer’s screenshot</Button>}
        </div>
      )}
      {canConfirm && (
        <div className="mt-3 grid gap-3 border-t border-a-border pt-3">
          <p className="text-[12.5px] text-a-muted">
            {cod ? 'Record the cash once you have received it from the courier or customer.' : 'Open your bank or UPI app and find this payment. Screenshots can be edited; only your own account shows that the money arrived.'}
          </p>
          {!cod && <TextInput label="Reference in your account" value={ref} error={errors.ref} onChange={(e) => setRef(e.target.value.replace(/\s/g, ''))} />}
          <TextInput label="Note (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-testid="checked-account" />
            <span>I have checked that {rupees(o.total_minor)} {cod ? 'was collected' : 'arrived in our bank / UPI account'}.{errors.checked && <span role="alert" className="block text-[12.5px] text-a-danger">{errors.checked}</span>}</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" busy={busy === 'paid'} disabled={!!busy} onClick={confirm}>{cod ? 'Record cash received' : 'Mark paid'}</Button>
          </div>
          {o.payment_status === 'pending_verification' && (
            <div className="grid gap-2 border-t border-a-border pt-3">
              <TextInput label="Payment not found? Reason for the customer" maxLength={300} value={reason} error={errors.reason} onChange={(e) => setReason(e.target.value)} />
              <Button tone="danger" className="justify-self-start" busy={busy === 'reject'} disabled={!!busy} onClick={reject}>Send back to the customer</Button>
            </div>
          )}
        </div>
      )}
      {!can('payments.confirm') && o.payment_status !== 'paid' && <p className="mt-2 text-[12.5px] text-a-muted">Only the owner marks orders as paid.</p>}
    </section>
  );
}

/** Packed → shipped with the courier and tracking number; then the store's own delivery updates. */
function ShippingPanel({ o, onChanged }: { o: AdminOrder; onChanged: () => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const couriers = useLoad<Courier[]>(() => (can('orders.manage') && ['packed', 'shipped'].includes(o.status) ? api.listCouriers() : Promise.resolve([])), [o.status]);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ courier: o.shipment?.courier_id ?? '', tracking: o.shipment?.tracking_number ?? '', expected: o.shipment?.expected_delivery ?? '', note: '' });
  const [upd, setUpd] = useState<{ kind: TrackingKind; note: string }>({ kind: 'in_transit', note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const active = (couriers.data ?? []).filter((c) => c.is_active);
  const chosen = active.find((c) => c.id === f.courier);

  async function ship() {
    const e: Record<string, string> = {};
    if (!chosen) e.courier = 'Choose a courier';
    if (chosen?.needs_tracking_number && !/^[A-Za-z0-9-]{4,40}$/.test(f.tracking.trim())) e.tracking = 'Enter the tracking number (AWB) from the courier receipt';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.saveShipment(o.id, f.courier, f.tracking.trim(), f.expected || null, f.note.trim());
      toast('ok', o.status === 'packed' ? `${o.order_number}: Shipped` : 'Courier details saved');
      setEditing(false);
      onChanged();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function update() {
    setBusy(true);
    try {
      await api.addTrackingUpdate(o.id, upd.kind, upd.note.trim());
      toast('ok', 'Update added');
      setUpd({ kind: 'in_transit', note: '' });
      onChanged();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="ship-form">
      <Select label="Courier" value={f.courier} error={errors.courier} onChange={(e) => setF({ ...f, courier: e.target.value })}>
        <option value="">Choose…</option>
        {active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <TextInput label={chosen && !chosen.needs_tracking_number ? 'Tracking number (optional)' : 'Tracking number (AWB)'} value={f.tracking} error={errors.tracking} maxLength={40}
        onChange={(e) => setF({ ...f, tracking: e.target.value.toUpperCase().replace(/\s/g, '') })} />
      <TextInput label="Expected delivery (optional)" type="date" value={f.expected} onChange={(e) => setF({ ...f, expected: e.target.value })} />
      <TextInput label="Note for the customer (optional)" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      {chosen && !chosen.tracking_url_template && <p className="text-[12.5px] text-a-muted sm:col-span-2">No tracking page is set for {chosen.name}, so the customer sees the tracking number without a link. The owner can add the courier’s page in Checkout › Couriers.</p>}
      <div className="sm:col-span-2 flex gap-2">
        <Button tone="primary" busy={busy} onClick={ship} data-testid="ship-save">{o.status === 'packed' ? 'Ship order' : 'Save courier details'}</Button>
        {editing && <Button onClick={() => setEditing(false)}>Cancel</Button>}
      </div>
    </div>
  );

  if (!o.shipment && o.status !== 'packed') return null;
  return (
    <section className="rounded-2xl border border-a-border p-4" data-testid="shipping-panel">
      <h3 className="mb-2 font-medium">Shipping</h3>
      {o.shipment && (
        <p className="mb-2">
          {o.shipment.courier}{o.shipment.tracking_number && <> · <b className="font-medium">{o.shipment.tracking_number}</b></>}
          {o.shipment.tracking_url && <> · <a className="text-a-accent" href={o.shipment.tracking_url} target="_blank" rel="noreferrer">Courier page</a></>}
          <span className="block text-[12.5px] text-a-muted">Shipped {istDateTime(o.shipment.shipped_at)}{o.shipment.expected_delivery ? ` · expected ${o.shipment.expected_delivery}` : ''}{o.shipment.delivered_at ? ` · delivered ${istDateTime(o.shipment.delivered_at)}` : ''}</span>
        </p>
      )}
      {can('orders.manage') && o.status === 'packed' && form}
      {can('orders.manage') && o.status === 'shipped' && (editing ? form : (
        <div className="grid gap-3">
          <Button tone="ghost" className="justify-self-start -ml-3" onClick={() => setEditing(true)}>Edit courier details</Button>
          <div className="grid gap-2 border-t border-a-border pt-3 sm:grid-cols-[200px_minmax(0,1fr)_auto] sm:items-end">
            <Select label="Delivery update" value={upd.kind} onChange={(e) => setUpd({ ...upd, kind: e.target.value as TrackingKind })}>
              {(Object.keys(TRACKING_KIND_LABEL) as TrackingKind[]).map((k) => <option key={k} value={k}>{TRACKING_KIND_LABEL[k]}</option>)}
            </Select>
            <TextInput label="Details (optional)" maxLength={300} value={upd.note} onChange={(e) => setUpd({ ...upd, note: e.target.value })} />
            <Button busy={busy} onClick={update} data-testid="tracking-add">Add update</Button>
          </div>
          <p className="text-[12.5px] text-a-muted">Add only what the courier or customer told you; the website does not track parcels by itself.</p>
        </div>
      ))}
    </section>
  );
}

/** Invoice: the owner creates it once the payment is confirmed; it is then frozen. */
function InvoicePanel({ o, onChanged }: { o: AdminOrder; onChanged: () => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const inv = useLoad(() => api.getInvoice(o.token), [o.token, o.payment_status]);
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try {
      const r = await api.issueInvoice(o.order_number);
      toast('ok', `Invoice ${r.number} created`);
      inv.reload();
      onChanged();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border border-a-border p-4" data-testid="invoice-panel">
      <h3 className="mb-1 font-medium">Invoice</h3>
      {inv.data ? (
        <p className="text-[13.5px]">
          <b className="font-medium" data-testid="admin-invoice-number">{inv.data.number}</b> · {inv.data.kind === 'tax_invoice' ? 'Tax invoice' : 'Invoice'}
          <a className="ml-2 text-a-accent underline" href={`/#/invoice/${o.token}`} target="_blank" rel="noopener">Open</a>
        </p>
      ) : o.payment_status !== 'paid' ? (
        <p className="text-[13px] text-a-muted">Available once the payment is confirmed.</p>
      ) : can('payments.confirm') ? (
        <Button tone="primary" busy={busy} onClick={create}>Create invoice</Button>
      ) : (
        <p className="text-[13px] text-a-muted">Not created yet. The owner can create it.</p>
      )}
    </section>
  );
}
