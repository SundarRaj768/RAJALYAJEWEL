import { useState } from 'react';
import { ApiError } from '../../api';
import type { Coupon, CouponInput } from '../../domain/checkout';
import { istDateTime } from '../../domain/orders';
import { useApi, useSession } from '../session';
import { Badge, Button, Empty, ErrorNote, Modal, PageHeader, Select, TableSkeleton, TextInput, Toggle, rupees, useLoad, useToast } from '../ui';

const blank: CouponInput = { code: '', description: '', kind: 'percent', value: 10, min_order_minor: 0, max_discount_minor: null, starts_at: null, ends_at: null, usage_limit: null, per_customer_limit: 1, category_slugs: [], is_active: true };
const rup = (minor: number | null) => (minor == null ? '' : String(minor / 100));
const toMinor = (t: string) => (t.trim() === '' ? null : Math.round(Number(t.replace(/[₹,\s]/g, '')) * 100));
const toInt = (t: string) => (t.trim() === '' ? null : Number(t));
// <input type="datetime-local"> works in local (IST) time
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(`${v}:00+05:30`).toISOString() : null);

export default function Coupons() {
  const api = useApi();
  const { can } = useSession();
  const list = useLoad(() => api.listCoupons(), []);
  const cats = useLoad(() => api.listCategories(), []);
  const [edit, setEdit] = useState<{ id?: string; c: CouponInput; money: { value: string; min: string; max: string } } | null>(null);
  const editable = can('settings.write');

  const open = (c?: Coupon) => {
    const base = c ? { ...c } : { ...blank };
    setEdit({ id: c?.id, c: base, money: { value: base.kind === 'fixed' ? rup(base.value) : String(base.value), min: rup(base.min_order_minor) === '0' ? '' : rup(base.min_order_minor), max: rup(base.max_discount_minor) } });
  };
  const status = (c: Coupon) => {
    const now = new Date().toISOString();
    if (!c.is_active) return <Badge tone="neutral">Off</Badge>;
    if (c.ends_at && c.ends_at < now) return <Badge tone="neutral">Ended</Badge>;
    if (c.starts_at && c.starts_at > now) return <Badge tone="warn">Starts later</Badge>;
    if (c.usage_limit != null && c.used >= c.usage_limit) return <Badge tone="neutral">Used up</Badge>;
    return <Badge tone="ok">Active</Badge>;
  };

  return (
    <>
      <PageHeader title="Coupons" sub="Codes you give to customers. The discount is always worked out by the database at checkout; codes are never listed publicly."
        actions={editable && <Button tone="primary" onClick={() => open()}>New coupon</Button>} />
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data ? <TableSkeleton /> : !list.data.length ? (
        <Empty title="No coupons yet">Create a code, then share it with your customers.</Empty>
      ) : (
        <div className="a-card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13.5px]" data-testid="coupon-table">
            <thead className="text-[12px] tracking-wide text-a-muted uppercase"><tr className="border-b border-a-border"><th className="p-3">Code</th><th className="p-3">Discount</th><th className="p-3">Rules</th><th className="p-3">Used</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id} className="border-b border-a-border last:border-0">
                  <td className="p-3 font-medium">{c.code}<span className="block text-[12px] font-normal text-a-muted">{c.description}</span></td>
                  <td className="p-3">{c.kind === 'percent' ? `${c.value}%${c.max_discount_minor ? ` (up to ${rupees(c.max_discount_minor)})` : ''}` : rupees(c.value)}</td>
                  <td className="p-3 text-[12.5px] text-a-muted">
                    {c.min_order_minor > 0 && <>From {rupees(c.min_order_minor)}<br /></>}
                    {c.ends_at && <>Until {istDateTime(c.ends_at)}<br /></>}
                    {c.per_customer_limit && <>{c.per_customer_limit}× per customer<br /></>}
                    {c.category_slugs.length > 0 && <>Only {c.category_slugs.join(', ')}</>}
                  </td>
                  <td className="p-3">{c.used}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
                  <td className="p-3">{status(c)}</td>
                  <td className="p-3 text-right">{editable && <Button tone="ghost" onClick={() => open(c)}>Edit</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <CouponForm edit={edit} setEdit={setEdit} categories={(cats.data ?? []).map((c) => ({ slug: c.slug, name: c.name }))} onSaved={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function CouponForm({ edit, setEdit, categories, onSaved }: {
  edit: { id?: string; c: CouponInput; money: { value: string; min: string; max: string } };
  setEdit: (e: { id?: string; c: CouponInput; money: { value: string; min: string; max: string } } | null) => void;
  categories: { slug: string; name: string }[];
  onSaved: () => void;
}) {
  const api = useApi();
  const toast = useToast();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { c, money } = edit;
  const set = (p: Partial<CouponInput>) => setEdit({ ...edit, c: { ...c, ...p } });
  const setMoney = (p: Partial<typeof money>) => setEdit({ ...edit, money: { ...money, ...p } });

  async function save() {
    const value = c.kind === 'fixed' ? toMinor(money.value) : toInt(money.value);
    const input: CouponInput = { ...c, value: value ?? 0, min_order_minor: toMinor(money.min) ?? 0, max_discount_minor: c.kind === 'percent' ? toMinor(money.max) : null };
    setBusy(true);
    try {
      await api.saveCoupon(input, edit.id);
      toast('ok', 'Coupon saved');
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal wide open title={edit.id ? `Edit ${c.code}` : 'New coupon'} onClose={() => setEdit(null)}
      footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={save}>Save coupon</Button></>}>
      <div className="grid gap-3 md:grid-cols-2" data-testid="coupon-form">
        <TextInput label="Code" maxLength={20} value={c.code} error={errors.code} hint="Capital letters and numbers, e.g. DIWALI10" onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
        <TextInput label="Note for staff (optional)" maxLength={200} value={c.description} error={errors.description} onChange={(e) => set({ description: e.target.value })} />
        <Select label="Discount type" value={c.kind} onChange={(e) => set({ kind: e.target.value as 'percent' | 'fixed' })}>
          <option value="percent">Percentage off</option>
          <option value="fixed">Amount off (₹)</option>
        </Select>
        <TextInput label={c.kind === 'percent' ? 'Percentage (1–90)' : 'Amount off (₹)'} inputMode="decimal" value={money.value} error={errors.value} onChange={(e) => setMoney({ value: e.target.value })} />
        <TextInput label="Smallest bag total (₹, optional)" inputMode="decimal" value={money.min} error={errors.min_order_minor} onChange={(e) => setMoney({ min: e.target.value })} />
        {c.kind === 'percent' && <TextInput label="Largest discount (₹, optional)" inputMode="decimal" value={money.max} error={errors.max_discount_minor} onChange={(e) => setMoney({ max: e.target.value })} />}
        <TextInput label="Starts (IST, optional)" type="datetime-local" value={toLocal(c.starts_at)} onChange={(e) => set({ starts_at: fromLocal(e.target.value) })} />
        <TextInput label="Ends (IST, optional)" type="datetime-local" value={toLocal(c.ends_at)} error={errors.ends_at} onChange={(e) => set({ ends_at: fromLocal(e.target.value) })} />
        <TextInput label="Total uses (optional)" inputMode="numeric" value={c.usage_limit == null ? '' : String(c.usage_limit)} error={errors.usage_limit} onChange={(e) => set({ usage_limit: toInt(e.target.value) })} />
        <TextInput label="Uses per customer (optional)" inputMode="numeric" value={c.per_customer_limit == null ? '' : String(c.per_customer_limit)} error={errors.per_customer_limit} hint="Counted by email" onChange={(e) => set({ per_customer_limit: toInt(e.target.value) })} />
        <fieldset className="md:col-span-2">
          <legend className="mb-1 text-[13px] text-a-muted">Only for these categories (none = everything)</legend>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((k) => (
              <button key={k.slug} type="button" aria-pressed={c.category_slugs.includes(k.slug)}
                onClick={() => set({ category_slugs: c.category_slugs.includes(k.slug) ? c.category_slugs.filter((x) => x !== k.slug) : [...c.category_slugs, k.slug] })}
                className={`min-h-9 rounded-full border px-3 text-[12.5px] ${c.category_slugs.includes(k.slug) ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-muted'}`}>{k.name}</button>
            ))}
          </div>
        </fieldset>
        <Toggle label="Code works" checked={c.is_active} onChange={(v) => set({ is_active: v })} />
      </div>
    </Modal>
  );
}
