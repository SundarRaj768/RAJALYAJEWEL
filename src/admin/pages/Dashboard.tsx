import { gem } from '../../utils/gems';
import { Plus } from 'lucide-react';
import { InstallApp } from '../../pwa/InstallApp';
import { href, go, useApi, useSession } from '../session';
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Skeleton, STATUS_TONE, TXN_LABEL, useLoad, when } from '../ui';

export default function Dashboard() {
  const api = useApi();
  const { can } = useSession();
  const { data: m, error, loading, reload } = useLoad(() => api.dashboard(), []);
  const all = useLoad(() => api.listProducts({ status: 'all', pageSize: 5000 }), []);
  const stockByCat = (() => {
    const map = new Map<string, { units: number; active: number; draft: number; other: number }>();
    for (const p of all.data?.rows ?? []) {
      if (p.status === 'archived') continue;
      const e = map.get(p.category_name) ?? { units: 0, active: 0, draft: 0, other: 0 };
      e.units += Math.max(0, p.available);
      if (p.status === 'active') e.active++;
      else if (p.status === 'draft') e.draft++;
      else e.other++;
      map.set(p.category_name, e);
    }
    return [...map.entries()].sort((a, b) => b[1].units - a[1].units);
  })();
  const maxUnits = Math.max(1, ...stockByCat.map(([, v]) => v.units));

  const tiles = m
    ? [
        { label: 'Total products', value: m.totalProducts, to: 'products' },
        { label: 'Active (on the website)', value: m.active, to: 'products' },
        { label: 'Drafts', value: m.draft, to: 'products' },
        { label: 'Inactive / archived', value: m.inactive + m.archived, to: 'products' },
        { label: 'Units available', value: m.availableStock, to: 'inventory' },
        { label: 'Low stock', value: m.lowStock, to: 'inventory', warn: m.lowStock > 0 },
        { label: 'Out of stock', value: m.outOfStock, to: 'inventory', warn: m.outOfStock > 0 },
        { label: 'Featured', value: m.featured, to: 'products' },
        { label: 'Missing a main photo', value: m.missingImages, to: 'products', warn: m.missingImages > 0 },
        { label: 'No model preview', value: m.withoutModelPreview, to: 'products' },
        { label: 'Categories', value: m.categories, to: 'categories' },
        { label: 'Collections', value: m.collections, to: 'collections' },
      ]
    : [];
  const maxCat = Math.max(1, ...(m?.byCategory.map((c) => c.count) ?? [1]));

  return (
    <>
      <PageHeader
        title="Dashboard"
        sub="Catalogue and stock at a glance. Sales and revenue are not tracked yet, so none are shown."
        actions={<>
          <InstallApp tone="light" label="Install admin app" />
          {can('catalogue.write') && <Button tone="primary" icon={<Plus size={16} />} onClick={() => go('products', 'new')}>Add product</Button>}
        </>}
      />
      {error && <ErrorNote message={error} onRetry={reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {loading && !m
          ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[92px]" />)
          : tiles.map((t, i) => {
              const g = gem(i);
              return (
                <a key={t.label} href={href(t.to)} className="a-card block p-4" style={{ ['--jc' as string]: `linear-gradient(90deg, ${g.deep}, ${g.c})`, ['--jc-solid' as string]: g.c, animationDelay: `${i * 50}ms`, background: `linear-gradient(160deg, ${g.c}14, var(--a-surface) 60%)` }}>
                  <p className="text-[12px] font-medium" style={{ color: g.deep }}>{t.label}</p>
                  <p className={`mt-1 font-serif text-[34px] leading-none ${t.warn ? 'text-a-warn' : ''}`}>{t.value.toLocaleString('en-IN')}</p>
                </a>
              );
            })}
      </div>

      {m && (
        <div className="mt-6 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <Card title="Products by category">
            {m.byCategory.length === 0 ? (
              <Empty title="No categories yet" />
            ) : (
              <ul className="space-y-2.5" aria-label="Products per category">
                {m.byCategory.map((c, ci) => (
                  <li key={c.name} className="grid grid-cols-[110px_1fr_32px] items-center gap-3 text-[13px]">
                    <span className="truncate">{c.name}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-a-raised">
                      <span className="block h-full rounded-full" style={{ width: `${(c.count / maxCat) * 100}%`, background: `linear-gradient(90deg, ${gem(ci).deep}, ${gem(ci).c})` }} />
                    </span>
                    <span className="text-right tabular-nums text-a-muted">{c.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Recently updated">
            {m.recentProducts.length === 0 ? (
              <Empty title="Nothing yet" />
            ) : (
              <ul className="divide-y divide-a-border">
                {m.recentProducts.map((p) => (
                  <li key={p.id}>
                    <a href={href('products', p.id)} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px] hover:text-a-accent">
                      <span className="truncate">{p.name}</span>
                      <span className="flex shrink-0 items-center gap-2"><Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge><span className="hidden text-[12px] text-a-muted sm:inline">{when(p.updated_at)}</span></span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Units available by category">
            {!stockByCat.length ? <Empty title="No stock yet" /> : (
              <ul className="space-y-2.5" aria-label="Units available per category" data-testid="chart-stock">
                {stockByCat.map(([name, v]) => (
                  <li key={name} className="grid grid-cols-[110px_1fr_40px] items-center gap-3 text-[13px]">
                    <span className="truncate">{name}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-a-raised"><span className="block h-full rounded-full bg-a-ok/70" style={{ width: `${(v.units / maxUnits) * 100}%` }} /></span>
                    <span className="text-right tabular-nums text-a-muted">{v.units}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Status by category">
            {!stockByCat.length ? <Empty title="No products yet" /> : (
              <>
                <ul className="space-y-2.5" aria-label="Active, draft and other products per category">
                  {stockByCat.map(([name, v]) => {
                    const t = Math.max(1, v.active + v.draft + v.other);
                    return (
                      <li key={name} className="grid grid-cols-[110px_1fr_40px] items-center gap-3 text-[13px]">
                        <span className="truncate">{name}</span>
                        <span className="flex h-2.5 overflow-hidden rounded-full bg-a-raised" title={`${v.active} active, ${v.draft} draft, ${v.other} inactive`}>
                          <span className="h-full bg-a-accent" style={{ width: `${(v.active / t) * 100}%` }} />
                          <span className="h-full bg-a-warn/60" style={{ width: `${(v.draft / t) * 100}%` }} />
                          <span className="h-full bg-a-muted/40" style={{ width: `${(v.other / t) * 100}%` }} />
                        </span>
                        <span className="text-right tabular-nums text-a-muted">{v.active + v.draft + v.other}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 flex gap-4 text-[12px] text-a-muted"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-a-accent" />Active</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-a-warn/60" />Draft</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-a-muted/40" />Inactive</span></p>
              </>
            )}
          </Card>
          <Card title="Latest stock movements" className="lg:col-span-2" actions={<a href={href('inventory')} className="text-[13px] text-a-accent">Open inventory</a>}>
            {m.recentTransactions.length === 0 ? (
              <Empty title="No stock movements yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[13px]">
                  <thead className="text-[12px] text-a-muted"><tr><th className="py-2 font-medium">When</th><th className="font-medium">Product</th><th className="font-medium">Type</th><th className="text-right font-medium">Qty</th><th className="text-right font-medium">On hand</th></tr></thead>
                  <tbody className="divide-y divide-a-border">
                    {m.recentTransactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 text-a-muted">{when(t.created_at)}</td>
                        <td>{t.product_name}</td>
                        <td>{TXN_LABEL[t.txn_type] ?? t.txn_type}</td>
                        <td className={`text-right tabular-nums ${t.quantity < 0 ? 'text-a-danger' : 'text-a-ok'}`}>{t.quantity > 0 ? `+${t.quantity}` : t.quantity}</td>
                        <td className="text-right tabular-nums">{t.on_hand_after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
