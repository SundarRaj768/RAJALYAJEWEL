import { useState } from 'react';
import type { AdminReturn, ReturnStatus } from '../../domain/returns';
import { RETURN_REASONS, REFUND_REF_RE } from '../../domain/returns';
import { istDateTime } from '../../domain/orders';
import { useApi, useSession } from '../session';
import { Badge, Button, Empty, ErrorNote, PageHeader, TableSkeleton, TextInput, rupees, useLoad, useToast } from '../ui';

const TABS: { key: ReturnStatus | 'all'; label: string }[] = [
  { key: 'requested', label: 'New' },
  { key: 'approved', label: 'Coming back' },
  { key: 'received', label: 'Received' },
  { key: 'refunded', label: 'Refunded' },
  { key: 'all', label: 'All' },
];
const TONE: Record<ReturnStatus, 'neutral' | 'ok' | 'warn' | 'danger' | 'accent'> = {
  requested: 'warn', approved: 'accent', rejected: 'neutral', received: 'accent', refunded: 'ok', closed: 'neutral',
};
const LABEL: Record<ReturnStatus, string> = { requested: 'New', approved: 'Approved', rejected: 'Declined', received: 'Received', refunded: 'Refunded', closed: 'Closed' };

/** Returns: approve or decline, receive the pieces (they go back into stock), then record the refund you sent. */
export default function Returns() {
  const api = useApi();
  const [tab, setTab] = useState<ReturnStatus | 'all'>('requested');
  const list = useLoad(() => api.listReturns(tab), [tab]);
  return (
    <>
      <PageHeader title="Returns" sub="Refunds are never made by the website: send the money yourself (UPI or bank), then record it here." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`min-h-10 rounded-full border px-4 text-[13px] ${tab === t.key ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-muted'}`}>{t.label}</button>
        ))}
      </div>
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data ? <TableSkeleton /> : !list.data.length ? (
        <Empty title="Nothing here">Return requests from customers will appear here.</Empty>
      ) : (
        <ul className="grid gap-3" data-testid="admin-returns">
          {list.data.map((r) => <ReturnRow key={r.id} r={r} onChanged={list.reload} />)}
        </ul>
      )}
    </>
  );
}

function ReturnRow({ r, onChanged }: { r: AdminReturn; onChanged: () => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState(String(r.refundable_minor / 100));
  const [ref, setRef] = useState('');
  const [checked, setChecked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>, ok: string) {
    setBusy(key);
    try {
      await fn();
      toast('ok', ok);
      onChanged();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  function refund() {
    const e: Record<string, string> = {};
    const minor = Math.round(Number(amount.replace(/[₹,\s]/g, '')) * 100);
    if (!Number.isFinite(minor) || minor < 1 || minor > r.refundable_minor) e.amount = `Up to ${rupees(r.refundable_minor)}`;
    if (!REFUND_REF_RE.test(ref.trim())) e.ref = 'Enter the reference from your bank or UPI app';
    if (!checked) e.checked = 'Tick this only after the money has gone out';
    setErrors(e);
    if (Object.keys(e).length) return;
    void run('refund', () => api.recordRefund(r.id, minor, ref.trim(), checked), 'Refund recorded');
  }

  return (
    <li className="a-card p-4 text-[13.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{r.order_number} · {r.customer}</span>
        <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>
      </div>
      <p className="mt-1">{r.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
      <p className="text-a-muted">{RETURN_REASONS[r.reason]}{r.details ? ` · “${r.details}”` : ''} · {istDateTime(r.created_at)}</p>
      {r.staff_note && <p className="text-a-muted">Note: {r.staff_note}</p>}
      {r.refund_minor != null && <p>Refunded {rupees(r.refund_minor)} · ref {r.refund_reference}</p>}

      {r.status === 'requested' && can('orders.manage') && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-[220px] flex-1"><TextInput label="Note to the customer" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} hint="Needed when declining" /></div>
          <Button tone="primary" busy={busy === 'ok'} onClick={() => run('ok', () => api.decideReturn(r.id, true, note), 'Return approved')}>Approve</Button>
          <Button busy={busy === 'no'} onClick={() => run('no', () => api.decideReturn(r.id, false, note), 'Return declined')}>Decline</Button>
        </div>
      )}
      {r.status === 'approved' && can('orders.manage') && (
        <Button className="mt-3" tone="primary" busy={busy === 'recv'} onClick={() => run('recv', () => api.receiveReturn(r.id), 'Received: pieces back in stock')}>Pieces received</Button>
      )}
      {r.status === 'received' && can('payments.confirm') && (
        r.payment_status === 'paid' ? (
          <div className="mt-3 grid gap-2 rounded-2xl border border-a-border p-3" data-testid="refund-form">
            <p className="text-[12.5px] text-a-muted">Send the refund from your bank or UPI app first. Up to {rupees(r.refundable_minor)} for these pieces (delivery not included).</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <TextInput label="Amount refunded (₹)" inputMode="decimal" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} />
              <TextInput label="Refund reference" value={ref} error={errors.ref} onChange={(e) => setRef(e.target.value)} />
            </div>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I have sent this refund to the customer</label>
            {errors.checked && <p className="text-a-danger">{errors.checked}</p>}
            <div><Button tone="primary" busy={busy === 'refund'} onClick={refund}>Record refund</Button></div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <p className="w-full text-[12.5px] text-a-muted">This order is not marked paid, so there is no refund to record.</p>
            <div className="min-w-[220px] flex-1"><TextInput label="Closing note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <Button busy={busy === 'close'} onClick={() => run('close', () => api.closeReturn(r.id, note), 'Return closed')}>Close return</Button>
          </div>
        )
      )}
    </li>
  );
}
