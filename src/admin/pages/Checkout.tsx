import { useEffect, useState } from 'react';
import { ApiError } from '../../api';
import { INDIAN_STATES } from '../../api/customer';
import { DEFAULT_CHECKOUT } from '../../domain/checkout';
import type { CheckoutSettings } from '../../domain/checkout';
import { useApi, useSession } from '../session';
import { Button, Card, ErrorNote, PageHeader, Skeleton, TextInput, Toggle, useLoad, useToast } from '../ui';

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
