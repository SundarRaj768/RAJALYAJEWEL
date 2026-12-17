import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { SalesReport } from '../../domain/reports';
import { addDays, istToday, reportCsv } from '../../domain/reports';
import { PAYMENT_METHOD_LABEL } from '../../domain/orders';
import { useApi } from '../session';
import { Button, Card, ErrorNote, PageHeader, Skeleton, rupees, useLoad } from '../ui';

type Range = { key: string; label: string; from: string; to: string };
function ranges(): Range[] {
  const t = istToday();
  const monthStart = `${t.slice(0, 8)}01`;
  const lastMonthEnd = addDays(monthStart, -1);
  return [
    { key: 'today', label: 'Today', from: t, to: t },
    { key: '7', label: 'Last 7 days', from: addDays(t, -6), to: t },
    { key: '30', label: 'Last 30 days', from: addDays(t, -29), to: t },
    { key: 'month', label: 'This month', from: monthStart, to: t },
    { key: 'last', label: 'Last month', from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
  ];
}
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Sales by IST day. Money that came in is never added to money still waiting. Built only from real orders. */
export default function Reports() {
  const api = useApi();
  const all = useMemo(ranges, []);
  const [range, setRange] = useState<Range>(all[2]);
  const [custom, setCustom] = useState({ from: all[2].from, to: all[2].to });
  const report = useLoad(() => api.salesReport(range.from, range.to), [range.from, range.to]);

  function download() {
    if (!report.data) return;
    const blob = new Blob([`\ufeff${reportCsv(report.data)}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sales-${range.from}-to-${range.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <>
      <PageHeader title="Reports" sub="Days are Indian time. ‘Collected’ counts orders confirmed paid, on the day they were paid; money still waiting is shown separately."
        actions={<Button onClick={download} disabled={!report.data}><Download size={15} aria-hidden="true" /> CSV</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-2" role="group" aria-label="Date range">
        {all.map((r) => (
          <button key={r.key} type="button" aria-pressed={range.key === r.key} onClick={() => setRange(r)}
            className={`min-h-10 rounded-full border px-4 text-[13px] ${range.key === r.key ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-muted'}`}>{r.label}</button>
        ))}
        <span className="flex flex-wrap items-end gap-2">
          <label className="grid text-[11.5px] text-a-muted">From<input type="date" className="a-input min-h-10" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></label>
          <label className="grid text-[11.5px] text-a-muted">To<input type="date" className="a-input min-h-10" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></label>
          <Button onClick={() => custom.from && custom.to && setRange({ key: 'custom', label: 'Custom', ...custom })}>Show</Button>
        </span>
      </div>
      {report.error ? <ErrorNote message={report.error} onRetry={report.reload} /> : !report.data ? <Skeleton className="h-96" /> : <Body r={report.data} />}
    </>
  );
}

function Body({ r }: { r: SalesReport }) {
  const s = r.summary;
  const empty = s.orders_placed === 0 && s.collected_minor === 0 && s.cancelled === 0;
  return (
    <div className="grid gap-4" data-testid="report">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Money collected" value={rupees(s.collected_minor)} note={`${s.collected_orders} paid order${s.collected_orders === 1 ? '' : 's'}${s.refunded_minor ? ` · refunds ${rupees(s.refunded_minor)}` : ''}`} testid="tile-collected" />
        <Tile label="Waiting for payment" value={rupees(s.waiting_minor)} note={`${s.waiting_orders} order${s.waiting_orders === 1 ? '' : 's'} · unpaid, being checked or cash on delivery`} testid="tile-waiting" />
        <Tile label="Orders placed" value={String(s.orders_placed)} note={`${rupees(s.placed_minor)} in total${s.cancelled ? ` · ${s.cancelled} cancelled` : ''}`} testid="tile-orders" />
        <Tile label="Average order" value={s.orders_placed ? rupees(Math.round(s.placed_minor / s.orders_placed)) : '—'} note={s.discount_minor ? `Coupon discounts ${rupees(s.discount_minor)}` : 'Before any refunds'} />
      </div>
      {empty ? (
        <Card><p className="text-[13.5px] text-a-muted">No orders in this period yet.</p></Card>
      ) : (
        <>
          <Card title="Money collected per day"><DailyChart r={r} /></Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Best-selling pieces">
              {r.top_products.length ? (
                <table className="w-full text-left text-[13px]" data-testid="top-products">
                  <thead className="text-[11.5px] text-a-muted uppercase"><tr><th className="py-1.5">Piece</th><th className="py-1.5 text-right">Sold</th><th className="py-1.5 text-right">Value</th></tr></thead>
                  <tbody>{r.top_products.map((p) => <tr key={p.sku + p.name} className="border-t border-a-border"><td className="py-1.5">{p.name}<span className="block text-[11.5px] text-a-muted">{p.sku}</span></td><td className="py-1.5 text-right">{p.quantity}</td><td className="py-1.5 text-right">{rupees(p.value_minor)}</td></tr>)}</tbody>
                </table>
              ) : <p className="text-[13px] text-a-muted">—</p>}
            </Card>
            <Card title="How customers paid">
              <table className="w-full text-left text-[13px]">
                <thead className="text-[11.5px] text-a-muted uppercase"><tr><th className="py-1.5">Method</th><th className="py-1.5 text-right">Orders</th><th className="py-1.5 text-right">Placed</th><th className="py-1.5 text-right">Paid so far</th></tr></thead>
                <tbody>{r.payment_methods.map((m) => <tr key={m.method} className="border-t border-a-border"><td className="py-1.5">{PAYMENT_METHOD_LABEL[m.method as keyof typeof PAYMENT_METHOD_LABEL] ?? m.method}</td><td className="py-1.5 text-right">{m.orders}</td><td className="py-1.5 text-right">{rupees(m.placed_minor)}</td><td className="py-1.5 text-right">{rupees(m.paid_minor)}</td></tr>)}</tbody>
              </table>
              {r.coupons.length > 0 && (
                <>
                  <h4 className="mt-4 mb-1 text-[12px] font-medium text-a-muted uppercase">Coupons used</h4>
                  <ul className="grid gap-1 text-[13px]">{r.coupons.map((c) => <li key={c.code} className="flex justify-between"><span>{c.code} × {c.uses}</span><span>−{rupees(c.discount_minor)}</span></li>)}</ul>
                </>
              )}
              {s.returns_requested > 0 && <p className="mt-3 text-[12.5px] text-a-muted">{s.returns_requested} return request{s.returns_requested === 1 ? '' : 's'} in this period.</p>}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, note, testid }: { label: string; value: string; note: string; testid?: string }) {
  return (
    <div className="a-card p-4" data-testid={testid}>
      <p className="text-[12px] text-a-muted">{label}</p>
      <p className="mt-1 text-[26px] leading-tight font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-[12px] text-a-muted">{note}</p>
    </div>
  );
}

/** One series (money collected), bars by day, week or month depending on the range; hover or tap a bar for details. */
function DailyChart({ r }: { r: SalesReport }) {
  const buckets = useMemo(() => {
    const n = r.daily.length;
    const size = n > 120 ? 30 : n > 45 ? 7 : 1;
    const out: { label: string; from: string; to: string; collected: number; placed: number; orders: number; refunded: number }[] = [];
    for (let i = 0; i < n; i += size) {
      const g = r.daily.slice(i, i + size);
      out.push({ label: size === 1 ? dayLabel(g[0].date) : `${dayLabel(g[0].date)}–${dayLabel(g[g.length - 1].date)}`, from: g[0].date, to: g[g.length - 1].date,
        collected: g.reduce((a, d) => a + d.collected_minor, 0), placed: g.reduce((a, d) => a + d.placed_minor, 0), orders: g.reduce((a, d) => a + d.orders, 0), refunded: g.reduce((a, d) => a + d.refunded_minor, 0) });
    }
    return out;
  }, [r.daily]);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...buckets.map((b) => b.collected), 1);
  const W = 720, H = 220, padB = 24, padL = 4;
  const step = (W - padL) / buckets.length;
  const bw = Math.max(2, step - 2);
  const h = hover != null ? buckets[hover] : null;
  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[220px] w-full" role="img" aria-label="Money collected per day; the table below has the same numbers" preserveAspectRatio="none" onMouseLeave={() => setHover(null)}>
          <line x1={0} x2={W} y1={H - padB} y2={H - padB} stroke="currentColor" strokeOpacity={0.15} />
          {buckets.map((b, i) => {
            const bh = ((H - padB - 8) * b.collected) / max;
            const x = padL + i * step;
            const y = H - padB - bh;
            const rr = Math.min(4, bw / 2, bh);
            return (
              <g key={b.from} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
                <rect x={x} y={0} width={step} height={H - padB} fill="transparent" />
                {bh > 0 && <path d={`M${x},${H - padB} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + bw - rr} Q${x + bw},${y} ${x + bw},${y + rr} V${H - padB} Z`}
                  fill="var(--a-accent)" opacity={hover == null || hover === i ? 1 : 0.45} />}
              </g>
            );
          })}
        </svg>
        {h && (
          <div className="pointer-events-none absolute top-1 rounded-xl border border-a-border bg-a-surface px-3 py-2 text-[12px] shadow-sm" data-testid="chart-tip"
            style={{ left: `min(calc(${((hover! + 0.5) / buckets.length) * 100}% ), calc(100% - 190px))` }}>
            <p className="font-medium">{h.label}</p>
            <p>Collected {rupees(h.collected)}</p>
            <p className="text-a-muted">{h.orders} order{h.orders === 1 ? '' : 's'} placed · {rupees(h.placed)}</p>
            {h.refunded > 0 && <p className="text-a-muted">Refunds {rupees(h.refunded)}</p>}
          </div>
        )}
        <div className="flex justify-between text-[11px] text-a-muted"><span>{buckets[0]?.label}</span><span>{buckets[buckets.length - 1]?.label}</span></div>
      </div>
      <details className="mt-3 text-[13px]">
        <summary className="cursor-pointer text-a-muted">Table</summary>
        <div className="max-h-72 overflow-auto">
          <table className="mt-2 w-full text-left">
            <thead className="text-[11.5px] text-a-muted uppercase"><tr><th className="py-1">Day</th><th className="py-1 text-right">Orders</th><th className="py-1 text-right">Placed</th><th className="py-1 text-right">Collected</th><th className="py-1 text-right">Refunds</th></tr></thead>
            <tbody>{r.daily.map((d) => <tr key={d.date} className="border-t border-a-border"><td className="py-1">{dayLabel(d.date)}</td><td className="py-1 text-right">{d.orders}</td><td className="py-1 text-right">{rupees(d.placed_minor)}</td><td className="py-1 text-right">{rupees(d.collected_minor)}</td><td className="py-1 text-right">{d.refunded_minor ? rupees(d.refunded_minor) : '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
