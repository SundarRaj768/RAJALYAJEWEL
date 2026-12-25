import { useState } from 'react';
import { PackagePlus, Search } from 'lucide-react';
import type { AdminProduct, ProductQuery } from '../../api';
import { stockStatus } from '../../domain/rules';
import type { StockTxnType } from '../../domain/rules';
import { href, useApi, useSession } from '../session';
import {
  Badge, Button, Card, Empty, ErrorNote, Modal, PageHeader, Toggle, STOCK_LABEL, STOCK_TONE, Select, TXN_LABEL, TableSkeleton, TextInput, Thumb, useLoad, useToast, when,
} from '../ui';

/** Which way each movement type moves the numbers, for the dialog's preview. */
const EFFECT: Record<StockTxnType, string> = {
  opening: 'Sets the starting count (only for items with no stock history)',
  received: 'Adds to on hand',
  returned: 'Adds back to on hand',
  adjustment: 'To reduce stock (sold in the shop, a typing mistake, lost) enter a minus number, e.g. -1. Also for adding after a count (+).',
  damaged: 'Moves units from on hand to damaged',
  reserved: 'Holds units for a customer; they stop being available',
  released: 'Releases held units back to available',
  sold: 'Recorded automatically when an order is shipped',
};

/** Owner's choice: the shop says "Only 2 left" when stock is low, or simply "In stock". */
function StockCountSwitch() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const state = useLoad(() => api.getShowStockCount(), []);
  const [saving, setSaving] = useState(false);
  if (state.data === null) return null;
  async function change(v: boolean) {
    setSaving(true);
    try {
      await api.setShowStockCount(v);
      toast('ok', v ? 'The shop now shows "Only 2 left" for low stock' : 'The shop now shows "In stock" instead of the count');
      state.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div data-testid="stock-count-switch"><Card className="mb-4 p-4">
      <Toggle
        label={'Show "Only 2 left" on the shop'}
        hint={can('settings.write') ? 'When stock is low, customers see how many are left. Turn off to show just "In stock". Out of stock always shows.' : 'Only the owner can change this.'}
        checked={state.data}
        disabled={saving || !can('settings.write')}
        onChange={change}
      />
    </Card></div>
  );
}

export default function Inventory() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const [stock, setStock] = useState<ProductQuery['stock']>('all');
  const [search, setSearch] = useState('');
  const list = useLoad(() => api.listProducts({ status: 'all', stock, search, pageSize: 1000, sort: 'stock', dir: 'asc' }), [stock, search]);
  const txns = useLoad(() => api.listTransactions(undefined, 40), []);
  const [target, setTarget] = useState<AdminProduct | null>(null);
  const [type, setType] = useState<StockTxnType>('received');
  const [qty, setQty] = useState('1');
  // for an adjustment: reduce (−) or add (+); the quantity box only ever needs digits (phone number pads have no minus key)
  const [dir, setDir] = useState<'down' | 'up'>('down');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const rows = (list.data?.rows ?? []).filter((p) => p.status !== 'archived');

  function open(p: AdminProduct) {
    setTarget(p);
    setType('received');
    setDir('down');
    setQty('1');
    setReason('');
    setErr('');
  }
  async function submit() {
    if (!target) return;
    const raw = qty.trim();
    const neg = /^[-−]/.test(raw);
    const count = Number(raw.replace(/^[-−+]/, ''));
    if (!Number.isInteger(count) || count <= 0) {
      setErr('Enter how many, e.g. 1');
      return;
    }
    // a pasted minus number means "reduce": that is an adjustment, whatever was picked
    if (neg && type !== 'adjustment') {
      setType('adjustment');
      setDir('down');
      setQty(String(count));
    }
    const kind: StockTxnType = neg ? 'adjustment' : type;
    const n = kind === 'adjustment' && (neg || dir === 'down') ? -count : count;
    if ((kind === 'adjustment' || kind === 'damaged') && !reason.trim()) {
      setErr('Pick or type a reason, then Save.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await api.adjustStock(target.id, kind, n, reason.trim());
      toast('ok', `Stock updated for ${target.name}`);
      setTarget(null);
      list.reload();
      txns.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Inventory" sub="Every change is recorded as a stock movement. Stock can never go below zero." />
      <StockCountSwitch />
      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-a-muted" aria-hidden="true" />
          <input className="a-input pl-9" placeholder="Search name or SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select className="a-input max-w-[180px]" aria-label="Stock filter" value={stock} onChange={(e) => setStock(e.target.value as ProductQuery['stock'])}>
          <option value="all">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option>
        </select>
      </div>
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <div className="a-card overflow-hidden">
        {list.loading && !list.data ? <div className="p-4"><TableSkeleton /></div> : rows.length === 0 ? <div className="p-4"><Empty title="Nothing to show" /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13.5px]">
              <thead className="border-b border-a-border bg-a-raised text-[12px] text-a-muted">
                <tr><th className="px-4 py-3 font-medium">Product</th><th className="text-right font-medium">On hand</th><th className="text-right font-medium">Reserved</th><th className="text-right font-medium">Damaged</th><th className="text-right font-medium">Available</th><th className="pl-4 font-medium">Status</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-a-border tabular-nums">
                {rows.map((p) => {
                  const st = stockStatus(p.available, p.low_stock_threshold, p.made_to_order);
                  return (
                    <tr key={p.id} data-testid="inventory-row">
                      <td className="px-4 py-2.5"><a href={href('products', p.id)} className="flex items-center gap-3 hover:text-a-accent"><Thumb src={p.images.find((i) => i.kind === 'main')?.url} /><span><span className="block">{p.name}</span><span className="text-[11.5px] text-a-muted">{p.sku} · alert at {p.low_stock_threshold}</span></span></a></td>
                      <td className="text-right">{p.on_hand}</td>
                      <td className="text-right text-a-muted">{p.reserved}</td>
                      <td className="text-right text-a-muted">{p.damaged}</td>
                      <td className="text-right font-medium">{p.available}</td>
                      <td className="pl-4"><Badge tone={STOCK_TONE[st]}>{STOCK_LABEL[st]}</Badge></td>
                      <td className="px-3 text-right">{can('stock.adjust') && <Button tone="ghost" icon={<PackagePlus size={15} />} onClick={() => open(p)}>Adjust</Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Card title="Stock movements" className="mt-6">
        {txns.error && <ErrorNote message={txns.error} onRetry={txns.reload} />}
        {!txns.data?.length ? <Empty title="No movements yet" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="text-[12px] text-a-muted"><tr><th className="py-2 font-medium">When</th><th className="font-medium">Product</th><th className="font-medium">Type</th><th className="text-right font-medium">Qty</th><th className="text-right font-medium">On hand after</th><th className="pl-4 font-medium">Reason</th><th className="font-medium">By</th></tr></thead>
              <tbody className="divide-y divide-a-border">
                {txns.data.map((t) => (
                  <tr key={t.id} data-testid="txn-row">
                    <td className="py-2 whitespace-nowrap text-a-muted">{when(t.created_at)}</td>
                    <td>{t.product_name}</td>
                    <td>{TXN_LABEL[t.txn_type]}</td>
                    <td className={`text-right tabular-nums ${t.quantity < 0 ? 'text-a-danger' : 'text-a-ok'}`}>{t.quantity > 0 ? `+${t.quantity}` : t.quantity}</td>
                    <td className="text-right tabular-nums">{t.on_hand_after}</td>
                    <td className="max-w-[220px] truncate pl-4 text-a-muted">{t.reason || '—'}</td>
                    <td className="text-a-muted">{t.performed_by_email ?? 'system'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!target} title="Adjust stock" onClose={() => setTarget(null)} footer={<><Button onClick={() => setTarget(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={submit}>Save movement</Button></>}>
        {target && (
          <div className="grid gap-4">
            <p className="text-[13.5px]"><b className="font-medium">{target.name}</b><span className="block text-a-muted">On hand {target.on_hand} · reserved {target.reserved} · available {target.available}</span></p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Add or reduce">
              <button type="button" onClick={() => { setType('received'); setErr(''); }} aria-pressed={type === 'received'}
                className={`min-h-12 rounded-xl border text-[14px] font-semibold ${type === 'received' ? 'border-transparent bg-a-ok text-white' : 'border-a-border text-a-text'}`}>＋ Add stock</button>
              <button type="button" onClick={() => { setType('adjustment'); setDir('down'); setErr(''); }} aria-pressed={type === 'adjustment' && dir === 'down'}
                className={`min-h-12 rounded-xl border text-[14px] font-semibold ${type === 'adjustment' && dir === 'down' ? 'border-transparent bg-a-danger text-white' : 'border-a-border text-a-text'}`}>− Reduce stock</button>
            </div>
            <Select label="Movement type" value={type} hint={type === 'adjustment' ? (dir === 'down' ? 'Takes units off on hand: sold in the shop, a typing mistake, lost' : 'Adds units after a count') : EFFECT[type]}
              onChange={(e) => { setType(e.target.value as StockTxnType); setErr(''); }}>
              {(Object.keys(EFFECT) as StockTxnType[]).filter((k) => k !== 'sold').map((k) => <option key={k} value={k}>{k === 'adjustment' ? 'Adjustment (reduce or add)' : TXN_LABEL[k]}</option>)}
            </Select>
            {type === 'adjustment' && (
              <div className="flex gap-2" role="group" aria-label="Direction">
                {(['down', 'up'] as const).map((d) => (
                  <button key={d} type="button" onClick={() => setDir(d)} aria-pressed={dir === d}
                    className={`min-h-10 flex-1 rounded-full border text-[13px] font-medium ${dir === d ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-text'}`}>
                    {d === 'down' ? '− Reduce' : '＋ Add'}
                  </button>
                ))}
              </div>
            )}
            <TextInput label={type === 'adjustment' ? (dir === 'down' ? 'How many to take off' : 'How many to add') : 'Quantity'} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
            <TextInput label={type === 'adjustment' || type === 'damaged' ? 'Reason (required)' : 'Note (optional)'} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            {(type === 'adjustment' || type === 'damaged' || /^[-−]/.test(qty.trim())) && (
              <div className="-mt-2 flex flex-wrap gap-2" data-testid="reason-chips">
                {(type === 'damaged' ? ['Broken', 'Stone missing', 'Plating faded'] : ['Sold in the shop', 'Typing mistake', 'Lost', 'Counted again']).map((r) => (
                  <button key={r} type="button" onClick={() => setReason(r)} className={`min-h-9 rounded-full border px-3 text-[12.5px] ${reason === r ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-text hover:border-a-accent'}`}>{r}</button>
                ))}
              </div>
            )}
            {err && <p role="alert" className="text-[13px] text-a-danger">{err}</p>}
          </div>
        )}
      </Modal>
    </>
  );
}
