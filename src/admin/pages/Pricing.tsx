import { useState } from 'react';
import { promoActive } from '../../domain/rules';
import { href, useApi, useSession } from '../session';
import { Badge, Empty, ErrorNote, PageHeader, TableSkeleton, rupees, useLoad } from '../ui';

type View = 'all' | 'discounted' | 'promo' | 'scheduled';

export default function Pricing() {
  const api = useApi();
  const { can } = useSession();
  const [view, setView] = useState<View>('all');
  const list = useLoad(() => api.listProducts({ status: 'all', pageSize: 1000, sort: 'name', dir: 'asc' }), []);
  const now = new Date();
  const rows = (list.data?.rows ?? []).filter((p) => p.status !== 'archived').filter((p) => {
    if (view === 'discounted') return p.discount_percent > 0;
    if (view === 'promo') return promoActive(p, now);
    if (view === 'scheduled') return p.promo_price_minor != null && !!p.promo_starts_at && new Date(p.promo_starts_at) > now;
    return true;
  });
  const tabs: [View, string][] = [['all', 'All'], ['discounted', 'Discounted from MRP'], ['promo', 'Promotion running'], ['scheduled', 'Promotion scheduled']];

  return (
    <>
      <PageHeader title="Pricing" sub="Selling price, MRP, discounts and time-limited promotions. Prices are fixed amounts; no live gold rate is used. Edit a price from the product page." />
      <div role="tablist" aria-label="Price views" className="mb-4 flex flex-wrap gap-2">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={view === k} type="button" onClick={() => setView(k)} className={`min-h-9 rounded-full px-4 text-[13px] ${view === k ? 'bg-a-accent text-a-accent-ink' : 'border border-a-border bg-a-surface text-a-muted hover:text-a-text'}`}>{label}</button>
        ))}
      </div>
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      <div className="a-card overflow-hidden">
        {list.loading && !list.data ? <div className="p-4"><TableSkeleton /></div> : rows.length === 0 ? <div className="p-4"><Empty title="Nothing here" /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-[13.5px]">
              <thead className="border-b border-a-border bg-a-raised text-[12px] text-a-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th><th className="text-right font-medium">MRP</th><th className="text-right font-medium">Selling</th><th className="text-right font-medium">Off MRP</th><th className="text-right font-medium">Promotion</th><th className="pl-4 font-medium">Window</th><th className="text-right font-medium">GST</th>
                  {can('cost.read') && <th className="px-4 text-right font-medium">Margin</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-a-border tabular-nums">
                {rows.map((p) => {
                  const live = promoActive(p, now);
                  const margin = p.purchase_cost_minor != null && p.price_minor ? Math.round(((p.price_minor - p.purchase_cost_minor) / p.price_minor) * 1000) / 10 : null;
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5"><a href={href('products', p.id)} className="hover:text-a-accent">{p.name}</a><span className="block text-[11.5px] text-a-muted">{p.sku}</span></td>
                      <td className="text-right text-a-muted">{rupees(p.mrp_minor)}</td>
                      <td className="text-right font-medium">{rupees(p.price_minor)}</td>
                      <td className="text-right">{p.discount_percent ? `${p.discount_percent}%` : '—'}</td>
                      <td className="text-right">{p.promo_price_minor != null ? rupees(p.promo_price_minor) : '—'}</td>
                      <td className="pl-4 text-[12px]">
                        {p.promo_price_minor != null && p.promo_starts_at && p.promo_ends_at ? (
                          <span className="flex items-center gap-2">
                            <Badge tone={live ? 'ok' : new Date(p.promo_ends_at) < now ? 'neutral' : 'warn'}>{live ? 'Running' : new Date(p.promo_ends_at) < now ? 'Ended' : 'Scheduled'}</Badge>
                            <span className="text-a-muted">{new Date(p.promo_starts_at).toLocaleDateString('en-IN')} – {new Date(p.promo_ends_at).toLocaleDateString('en-IN')}</span>
                          </span>
                        ) : '—'}
                      </td>
                      <td className="text-right text-a-muted">{p.tax_rate_bp / 100}%</td>
                      {can('cost.read') && <td className="px-4 text-right">{margin == null ? '—' : `${margin}%`}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
