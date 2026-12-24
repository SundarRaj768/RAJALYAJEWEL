import { useEffect, useMemo, useState } from 'react';
import { Copy, Plus, Search, Trash2 } from 'lucide-react';
import type { ProductQuery } from '../../api';
import { stockStatus } from '../../domain/rules';
import type { ProductStatus } from '../../domain/rules';
import { go, href, useApi, useSession } from '../session';
import {
  Badge, Button, Empty, ErrorNote, PageHeader, Pagination, STATUS_TONE, STOCK_LABEL, STOCK_TONE, TableSkeleton, Thumb, rupees, useConfirm, useLoad, useToast,
} from '../ui';

const PAGE = 15;

export default function Products() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState<ProductQuery>({ search: '', status: 'all', category_id: 'all', stock: 'all', sort: 'updated', dir: 'desc', page: 1, pageSize: PAGE });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // one action per row at a time: a quick double tap must not make two copies
  const [working, setWorking] = useState<string | null>(null);

  // debounce the search box
  useEffect(() => {
    const t = window.setTimeout(() => setQ((x) => (x.search === search ? x : { ...x, search, page: 1 })), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const cats = useLoad(() => api.listCategories(), []);
  const list = useLoad(() => api.listProducts(q), [JSON.stringify(q)]);
  useEffect(() => setSelected(new Set()), [list.data]);

  const rows = useMemo(() => list.data?.rows ?? [], [list.data]);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const set = (patch: Partial<ProductQuery>) => setQ((x) => ({ ...x, page: 1, ...patch }));

  async function bulk(status: ProductStatus) {
    const ids = [...selected];
    if (status === 'archived' && !(await confirm({ title: 'Archive products?', body: `${ids.length} product(s) will be hidden from the website. You can restore them later.`, confirm: 'Archive', danger: true }))) return;
    setBusy(true);
    try {
      await api.setStatus(ids, status);
      toast('ok', `${ids.length} product(s) set to ${status}`);
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function bulkCategory(categoryId: string) {
    if (!categoryId) return;
    setBusy(true);
    try {
      await api.setCategory([...selected], categoryId);
      toast('ok', 'Category updated');
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function duplicate(id: string) {
    if (working) return;
    setWorking(id);
    try {
      const copy = await api.duplicateProduct(id);
      toast('ok', `Draft copy created: ${copy.sku}`);
      go('products', copy.id);
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setWorking(null);
    }
  }
  async function removeForGood(id: string, name: string, sku: string, status: ProductStatus) {
    if (working) return;
    setWorking(id);
    try {
      const used = await api.productOrderCount(id);
      if (used > 0) {
        toast('error', `${name} is in ${used} order line${used === 1 ? '' : 's'}, so it can't be deleted. Archive it instead.`);
        return;
      }
      const ok = await confirm({
        title: 'Delete for good?',
        body: `${name} (${sku}) will be removed completely, with its stock history. This cannot be undone.${status === 'active' ? ' It is on the website now and will disappear from it.' : ''} Its photos stay in the Media library.`,
        confirm: 'Delete for good',
        danger: true,
      });
      if (!ok) return;
      await api.deleteProductPermanently(id);
      toast('ok', `${sku} deleted`);
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setWorking(null);
    }
  }

  const sortBy = (sort: ProductQuery['sort']) => set({ sort, dir: q.sort === sort && q.dir === 'asc' ? 'desc' : 'asc' });
  const arrow = (s: ProductQuery['sort']) => (q.sort === s ? (q.dir === 'asc' ? ' ↑' : ' ↓') : '');

  return (
    <>
      <PageHeader
        title="Products"
        sub="Only active products appear on the website. Drafts, inactive and archived items stay private."
        actions={can('catalogue.write') && <Button tone="primary" icon={<Plus size={16} />} onClick={() => go('products', 'new')}>Add product</Button>}
      />

      <div className="a-card mb-4 grid gap-3 p-4 md:grid-cols-[1.5fr_repeat(3,1fr)]">
        <label className="relative">
          <span className="sr-only">Search products</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-a-muted" aria-hidden="true" />
          <input className="a-input pl-9" placeholder="Search name, SKU or material" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select className="a-input" aria-label="Status" value={q.status} onChange={(e) => set({ status: e.target.value as ProductQuery['status'] })}>
          <option value="all">All statuses</option><option value="active">Active</option><option value="draft">Draft</option><option value="inactive">Inactive</option><option value="archived">Archived</option>
        </select>
        <select className="a-input" aria-label="Category" value={q.category_id} onChange={(e) => set({ category_id: e.target.value })}>
          <option value="all">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="a-input" aria-label="Stock" value={q.stock} onChange={(e) => set({ stock: e.target.value as ProductQuery['stock'] })}>
          <option value="all">Any stock</option><option value="low">Low stock</option><option value="out">Out of stock</option>
        </select>
      </div>

      {selected.size > 0 && can('catalogue.write') && (
        <div className="a-card mb-3 flex flex-wrap items-center gap-2 p-3 text-[13px]" role="region" aria-label="Bulk actions">
          <span className="px-2 font-medium">{selected.size} selected</span>
          <Button busy={busy} onClick={() => bulk('active')}>Publish</Button>
          <Button busy={busy} onClick={() => bulk('inactive')}>Unpublish</Button>
          <Button busy={busy} tone="danger" onClick={() => bulk('archived')}>Archive</Button>
          <select className="a-input max-w-[200px]" aria-label="Move to category" defaultValue="" onChange={(e) => { void bulkCategory(e.target.value); e.target.value = ''; }}>
            <option value="">Move to category…</option>
            {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Button tone="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      <div className="a-card overflow-hidden">
        {list.loading && !list.data ? (
          <div className="p-4"><TableSkeleton /></div>
        ) : rows.length === 0 ? (
          <div className="p-4"><Empty title="No products match">Try clearing the search or filters.</Empty></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-[13.5px]">
              <thead className="border-b border-a-border bg-a-raised text-[12px] text-a-muted">
                <tr>
                  {can('catalogue.write') && (
                    <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={() => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
                  )}
                  <th className="px-3 py-3 font-medium"><button type="button" onClick={() => sortBy('name')}>Product{arrow('name')}</button></th>
                  <th className="font-medium">Category</th>
                  <th className="font-medium"><button type="button" onClick={() => sortBy('price')}>Price{arrow('price')}</button></th>
                  <th className="font-medium"><button type="button" onClick={() => sortBy('stock')}>Stock{arrow('stock')}</button></th>
                  <th className="font-medium">Status</th>
                  <th className="font-medium"><button type="button" onClick={() => sortBy('updated')}>Updated{arrow('updated')}</button></th>
                  <th className="px-3 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-border">
                {rows.map((p) => {
                  const st = stockStatus(p.available, p.low_stock_threshold, p.made_to_order);
                  const main = p.images.find((i) => i.kind === 'main')?.url;
                  return (
                    <tr key={p.id} className="hover:bg-a-raised/60" data-testid="product-row">
                      {can('catalogue.write') && (
                        <td className="px-4"><input type="checkbox" aria-label={`Select ${p.name}`} checked={selected.has(p.id)} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} /></td>
                      )}
                      <td className="px-3 py-2.5">
                        <a href={href('products', p.id)} className="flex items-center gap-3 hover:text-a-accent">
                          <Thumb src={main} />
                          <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="text-[12px] text-a-muted">{p.sku}</span></span>
                        </a>
                      </td>
                      <td>{p.category_name}</td>
                      <td className="tabular-nums">
                        {rupees(p.price_minor)}
                        {p.discount_percent > 0 && <span className="block text-[11.5px] text-a-muted line-through">{rupees(p.mrp_minor)}</span>}
                      </td>
                      <td><Badge tone={STOCK_TONE[st]}>{st === 'made_to_order' ? STOCK_LABEL[st] : `${p.available} · ${STOCK_LABEL[st]}`}</Badge></td>
                      <td><Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge></td>
                      <td className="text-[12.5px] text-a-muted">{new Date(p.updated_at).toLocaleDateString('en-IN')}</td>
                      <td className="px-3 text-right">
                        <span className="inline-flex items-center gap-1">
                          {can('catalogue.write') && (
                            <button type="button" disabled={working !== null} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-accent-soft hover:text-a-accent disabled:opacity-40" aria-label={`Duplicate ${p.name}`} title="Duplicate as draft" onClick={() => duplicate(p.id)}><Copy size={15} /></button>
                          )}
                          {can('catalogue.delete') && (
                            <button type="button" disabled={working !== null} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-red-50 hover:text-red-600 disabled:opacity-40" aria-label={`Delete ${p.name} for good`} title="Delete for good (only if never ordered)" data-testid="product-delete" onClick={() => removeForGood(p.id, p.name, p.sku, p.status)}><Trash2 size={15} /></button>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-a-border px-4 pb-3"><Pagination page={q.page ?? 1} pageSize={PAGE} total={list.data?.total ?? 0} onPage={(page) => setQ((x) => ({ ...x, page }))} /></div>
      </div>
    </>
  );
}
