import { useEffect, useState } from 'react';
import { ApiError } from '../../api';
import { INDIAN_STATES } from '../../api/customer';
import { DEFAULT_CHECKOUT } from '../../domain/checkout';
import type { CheckoutSettings } from '../../domain/checkout';
import type { Courier } from '../../domain/shipping';
import { useApi, useSession } from '../session';
import { Button, Card, ErrorNote, PageHeader, Select, Skeleton, TextArea, TextInput, Toggle, useLoad, useToast } from '../ui';
import type { InvoiceSettings } from '../../domain/invoice';
import type { ReturnSettings } from '../../domain/returns';

/** ₹ text box <-> paise. Empty means "not set". */
const toRupees = (minor: number | null) => (minor == null ? '' : String(minor / 100));
function toMinor(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

export default function CheckoutSettingsPage() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const load = useLoad(() => api.getCheckoutSettings(), []);
  const [s, setS] = useState<CheckoutSettings | null>(null);
  const [money, setMoney] = useState({ shipping: '', free: '', min: '', codMax: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const editable = can('settings.write');

  useEffect(() => {
    if (!load.data) return;
    setS(load.data);
    setMoney({ shipping: toRupees(load.data.shipping_fee_minor), free: toRupees(load.data.free_shipping_above_minor), min: load.data.min_order_minor ? toRupees(load.data.min_order_minor) : '', codMax: toRupees(load.data.cod_max_order_minor) });
  }, [load.data]);

  if (load.error) return <ErrorNote message={load.error} onRetry={load.reload} />;
  if (!s) return <Skeleton className="h-96" />;
  const set = (p: Partial<CheckoutSettings>) => setS({ ...s, ...p });
  const toggleState = (st: string) => set({ ship_states: s.ship_states.includes(st) ? s.ship_states.filter((x) => x !== st) : [...s.ship_states, st] });

  async function save() {
    if (!s) return;
    const next: CheckoutSettings = {
      ...s,
      shipping_fee_minor: toMinor(money.shipping),
      free_shipping_above_minor: toMinor(money.free),
      min_order_minor: toMinor(money.min) ?? 0,
      cod_max_order_minor: toMinor(money.codMax),
      upi_id: s.upi_id?.trim() || null,
      upi_payee_name: s.upi_payee_name?.trim() || null,
    };
    const local: Record<string, string> = {};
    if (Number.isNaN(next.shipping_fee_minor)) local.shipping_fee_minor = 'Enter an amount in rupees';
    if (Number.isNaN(next.free_shipping_above_minor)) local.free_shipping_above_minor = 'Enter an amount in rupees';
    if (Number.isNaN(next.min_order_minor)) local.min_order_minor = 'Enter an amount in rupees';
    if (Number.isNaN(next.cod_max_order_minor)) local.cod_max_order_minor = 'Enter an amount in rupees';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api.saveCheckoutSettings(next);
      toast('ok', 'Checkout settings saved');
      load.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Checkout"
        sub="Delivery charges, where you deliver and how GST is shown. Prices and stock are always checked by the database at checkout."
        actions={editable && <Button tone="primary" busy={busy} onClick={save}>Save</Button>}
      />
      {!editable && <p className="mb-4 rounded-2xl bg-a-accent-soft px-4 py-3 text-[13px]">Only the owner can change checkout settings.</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Online ordering">
          <Toggle
            label="Open online ordering"
            hint="When on, shoppers can place orders and pay by the ways you turn on below. Needs a delivery charge and at least one way to pay."
            checked={s.checkout_enabled}
            disabled={!editable}
            onChange={(v) => set({ checkout_enabled: v })}
          />
          {errors.checkout_enabled && <p role="alert" className="mt-2 text-[13px] text-a-danger">{errors.checkout_enabled}</p>}
        </Card>

        <Card title="Ways to pay">
          <div className="grid gap-5">
            <div className="grid gap-3">
              <Toggle label="UPI (shopper pays your UPI ID)" checked={s.upi_enabled} disabled={!editable} onChange={(v) => set({ upi_enabled: v })}
                hint="After ordering, the shopper sees your UPI ID and a QR code, pays, and sends the reference. You mark the order paid only after you see the money in your account." />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInput label="Your UPI ID" placeholder="shopname@okhdfcbank" autoComplete="off" disabled={!editable} value={s.upi_id ?? ''} error={errors.upi_id}
                  hint="Check it carefully: shoppers send money to this ID." onChange={(e) => set({ upi_id: e.target.value.trim() || null })} />
                <TextInput label="Name shown to shoppers (optional)" maxLength={60} disabled={!editable} value={s.upi_payee_name ?? ''} error={errors.upi_payee_name}
                  onChange={(e) => set({ upi_payee_name: e.target.value || null })} />
              </div>
            </div>
            <div className="grid gap-3 border-t border-a-border pt-4">
              <Toggle label="Cash on delivery" checked={s.cod_enabled} disabled={!editable} onChange={(v) => set({ cod_enabled: v })}
                hint="The order is confirmed at once and its pieces are set aside. You record the cash as paid after delivery." />
              <TextInput label="Cash on delivery only up to (₹)" inputMode="decimal" placeholder="No limit" disabled={!editable} value={money.codMax} error={errors.cod_max_order_minor}
                hint="Optional. Larger orders must be paid by UPI." onChange={(e) => setMoney({ ...money, codMax: e.target.value })} />
            </div>
          </div>
        </Card>

        <Card title="Delivery">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label="Delivery charge per order (₹)" inputMode="decimal" placeholder="Not set" hint="Enter 0 for free delivery." disabled={!editable}
              value={money.shipping} error={errors.shipping_fee_minor} onChange={(e) => setMoney({ ...money, shipping: e.target.value })} />
            <TextInput label="Free delivery from (₹)" inputMode="decimal" placeholder="Never free" hint="Optional" disabled={!editable}
              value={money.free} error={errors.free_shipping_above_minor} onChange={(e) => setMoney({ ...money, free: e.target.value })} />
            <TextInput label="Smallest order (₹)" inputMode="decimal" placeholder="No minimum" hint="Optional" disabled={!editable}
              value={money.min} error={errors.min_order_minor} onChange={(e) => setMoney({ ...money, min: e.target.value })} />
          </div>
        </Card>

        <Card title="Orders">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label="Order number prefix" maxLength={5} disabled={!editable} value={s.order_prefix} error={errors.order_prefix}
              hint={`Orders look like ${s.order_prefix || 'ORD'}-2026-000001`} onChange={(e) => set({ order_prefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} />
            <TextInput label="Hold unpaid orders for (minutes)" inputMode="numeric" disabled={!editable} value={String(s.reservation_minutes)} error={errors.reservation_minutes}
              hint="Pieces in an unpaid order are kept aside this long, then go back on sale." onChange={(e) => set({ reservation_minutes: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
          </div>
        </Card>

        <Card title="Website address">
          <TextInput label="Your website address" placeholder="https://yourshop.example" disabled={!editable} value={s.site_url ?? ''} error={errors.site_url}
            hint="Used for order links in messages to customers." onChange={(e) => set({ site_url: e.target.value.trim() || null })} />
        </Card>

        {can('orders.read') && <Couriers editable={editable} />}
        <InvoiceDetails editable={editable} gstRegistered={load.data?.gst_registered ?? false} />
        <ReturnsCard editable={editable} />

        <Card title="States you deliver to">
          <p className="mb-3 text-[13px] text-a-muted">{s.ship_states.length ? `${s.ship_states.length} selected` : 'None selected: all of India.'}</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="States you deliver to">
            {INDIAN_STATES.map((st) => (
              <button key={st} type="button" disabled={!editable} aria-pressed={s.ship_states.includes(st)} onClick={() => toggleState(st)}
                className={`min-h-9 rounded-full border px-3 text-[12.5px] ${s.ship_states.includes(st) ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-muted hover:text-a-text'}`}>
                {st}
              </button>
            ))}
          </div>
          {s.ship_states.length > 0 && editable && <Button tone="ghost" className="mt-2" onClick={() => set({ ship_states: [] })}>Deliver to all of India</Button>}
        </Card>

        <Card title="GST">
          <div className="grid gap-4">
            <Toggle label="The business is registered for GST" hint="Leave off if you are not registered. No tax line is shown to shoppers then."
              checked={s.gst_registered} disabled={!editable} onChange={(v) => set({ gst_registered: v })} />
            {s.gst_registered && (
              <fieldset className="grid gap-2 text-[13.5px]" disabled={!editable}>
                <legend className="mb-1 text-[13px] text-a-muted">Product prices on the website…</legend>
                <label className="flex items-center gap-2"><input type="radio" name="tax" checked={s.prices_include_tax} onChange={() => set({ prices_include_tax: true })} /> already include GST</label>
                <label className="flex items-center gap-2"><input type="radio" name="tax" checked={!s.prices_include_tax} onChange={() => set({ prices_include_tax: false })} /> do not include GST (added at checkout)</label>
              </fieldset>
            )}
            <p className="text-[12.5px] text-a-muted">Each product's GST rate is set on the product (Products › Pricing). Please confirm the rates and your GST details with your accountant; the website does not decide them.</p>
          </div>
        </Card>
      </div>
      {JSON.stringify(s) === JSON.stringify(DEFAULT_CHECKOUT) && (
        <p className="mt-4 text-[13px] text-a-muted">Nothing is set yet. Until you set a delivery charge and open ordering, shoppers see their bag total and can enquire with you.</p>
      )}
    </>
  );
}

/** Couriers you ship with. Add each courier's real tracking page; no addresses are assumed. */
function Couriers({ editable }: { editable: boolean }) {
  const api = useApi();
  const toast = useToast();
  const list = useLoad(() => api.listCouriers(), []);
  const [edit, setEdit] = useState<{ id?: string; name: string; tracking_url_template: string; needs_tracking_number: boolean; is_active: boolean; display_order: number } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const { id, ...c } = edit;
      await api.saveCourier({ ...c, tracking_url_template: c.tracking_url_template.trim() || null }, id);
      toast('ok', 'Courier saved');
      setEdit(null);
      setErrors({});
      list.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Couriers">
      <p className="mb-3 text-[12.5px] text-a-muted">Add each courier’s tracking page with {'{awb}'} where the tracking number goes (copy it from the courier’s website). Without it, customers see the tracking number only.</p>
      {!list.data ? <Skeleton className="h-24" /> : (
        <ul className="grid gap-1.5 text-[13.5px]" data-testid="courier-list">
          {list.data.map((c: Courier) => (
            <li key={c.id} className="flex items-center justify-between gap-2">
              <span className={c.is_active ? '' : 'text-a-muted line-through'}>{c.name}{c.tracking_url_template ? ' · tracking link set' : ''}</span>
              {editable && <Button tone="ghost" onClick={() => setEdit({ id: c.id, name: c.name, tracking_url_template: c.tracking_url_template ?? '', needs_tracking_number: c.needs_tracking_number, is_active: c.is_active, display_order: c.display_order })}>Edit</Button>}
            </li>
          ))}
        </ul>
      )}
      {editable && !edit && <Button className="mt-3" onClick={() => setEdit({ name: '', tracking_url_template: '', needs_tracking_number: true, is_active: true, display_order: (list.data?.length ?? 0) + 1 })}>Add courier</Button>}
      {edit && (
        <div className="mt-3 grid gap-3 rounded-2xl border border-a-border p-3" data-testid="courier-form">
          <TextInput label="Courier name" value={edit.name} error={errors.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <TextInput label="Tracking page (optional)" placeholder="https://…{awb}…" value={edit.tracking_url_template} error={errors.tracking_url_template} onChange={(e) => setEdit({ ...edit, tracking_url_template: e.target.value })} />
          <Toggle label="Needs a tracking number" checked={edit.needs_tracking_number} onChange={(v) => setEdit({ ...edit, needs_tracking_number: v })} />
          <Toggle label="Show when shipping" checked={edit.is_active} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <div className="flex gap-2"><Button tone="primary" busy={busy} onClick={save}>Save courier</Button><Button onClick={() => { setEdit(null); setErrors({}); }}>Cancel</Button></div>
        </div>
      )}
    </Card>
  );
}

/** Details printed on invoices. Nothing is filled in for the owner: GSTIN and HSN only if they have them. */
function InvoiceDetails({ editable, gstRegistered }: { editable: boolean; gstRegistered: boolean }) {
  const api = useApi();
  const toast = useToast();
  const load = useLoad(() => api.getInvoiceSettings(), []);
  const [draft, setDraft] = useState<InvoiceSettings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const s = draft ?? load.data;
  const set = (p: Partial<InvoiceSettings>) => s && setDraft({ ...s, ...p });
  async function save() {
    if (!s) return;
    setBusy(true);
    try {
      await api.saveInvoiceSettings({ ...s, gstin: s.gstin?.trim().toUpperCase() || null, default_hsn: s.default_hsn?.trim() || null });
      toast('ok', 'Invoice details saved');
      setErrors({});
      setDraft(null);
      load.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Invoice details">
      {!s ? <Skeleton className="h-40" /> : (
        <fieldset className="grid gap-3" disabled={!editable} data-testid="invoice-settings">
          <TextInput label="Business name (as registered)" maxLength={120} value={s.legal_name} error={errors.legal_name} onChange={(e) => set({ legal_name: e.target.value })} />
          <TextArea label="Business address" rows={3} maxLength={400} value={s.address} error={errors.address} onChange={(e) => set({ address: e.target.value })} />
          <Select label="State" value={s.seller_state} error={errors.seller_state} onChange={(e) => set({ seller_state: e.target.value })}>
            <option value="">Choose…</option>
            {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
          </Select>
          {gstRegistered
            ? <TextInput label="GSTIN" maxLength={15} autoCapitalize="characters" value={s.gstin ?? ''} error={errors.gstin} hint="Needed for tax invoices" onChange={(e) => set({ gstin: e.target.value.toUpperCase().replace(/\s/g, '') || null })} />
            : <p className="text-[12.5px] text-a-muted">GST is off (see the GST card), so invoices show no tax and no GSTIN.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label="Invoice number starts with" maxLength={6} value={s.prefix} error={errors.prefix} hint={`e.g. ${s.prefix || 'INV'}/2026-27/0001`} onChange={(e) => set({ prefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} />
            <TextInput label="HSN code (optional)" inputMode="numeric" maxLength={8} value={s.default_hsn ?? ''} error={errors.default_hsn} hint="Ask your accountant" onChange={(e) => set({ default_hsn: e.target.value.replace(/\D/g, '') || null })} />
          </div>
          <TextInput label="Note at the bottom (optional)" maxLength={300} value={s.note} error={errors.note} onChange={(e) => set({ note: e.target.value })} />
          {editable && <div><Button tone="primary" busy={busy} disabled={!draft} onClick={save}>Save invoice details</Button></div>}
        </fieldset>
      )}
    </Card>
  );
}

/** Returns stay off until the owner chooses the number of days; the website never assumes one. */
function ReturnsCard({ editable }: { editable: boolean }) {
  const api = useApi();
  const toast = useToast();
  const load = useLoad(() => api.getReturnSettings(), []);
  const [draft, setDraft] = useState<ReturnSettings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const s = draft ?? load.data;
  const set = (p: Partial<ReturnSettings>) => s && setDraft({ ...s, ...p });
  async function save() {
    if (!s) return;
    setBusy(true);
    try {
      await api.saveReturnSettings(s);
      toast('ok', 'Returns saved');
      setErrors({});
      setDraft(null);
      load.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Returns">
      {!s ? <Skeleton className="h-32" /> : (
        <fieldset className="grid gap-3" disabled={!editable} data-testid="return-settings">
          <Toggle label="Customers can ask to return pieces" hint="Off until you decide your policy. Refunds are always made by you, never automatically."
            checked={s.returns_enabled} onChange={(v) => set({ returns_enabled: v })} />
          <TextInput label="Days after delivery to ask" inputMode="numeric" maxLength={2} value={s.window_days == null ? '' : String(s.window_days)} error={errors.window_days}
            hint="Your choice, 1 to 60" onChange={(e) => set({ window_days: e.target.value.trim() === '' ? null : Number(e.target.value.replace(/\D/g, '')) })} />
          <TextArea label="Return policy shown to customers (optional)" rows={3} maxLength={1000} value={s.policy_text} error={errors.policy_text}
            placeholder="For example, which pieces can be returned and in what condition" onChange={(e) => set({ policy_text: e.target.value })} />
          <p className="text-[12.5px] text-a-muted">Please check your return policy with your adviser; the website shows only what you write here.</p>
          {editable && <div><Button tone="primary" busy={busy} disabled={!draft} onClick={save}>Save returns</Button></div>}
        </fieldset>
      )}
    </Card>
  );
}
