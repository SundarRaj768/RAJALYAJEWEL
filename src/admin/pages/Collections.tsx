import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '../../api';
import type { AdminCollection } from '../../api';
import { slugify } from '../../domain/rules';
import { useApi, useSession } from '../session';
import { Badge, Button, Empty, ErrorNote, Modal, PageHeader, TableSkeleton, TextArea, TextInput, Toggle, useConfirm, useLoad, useToast } from '../ui';

type Draft = Omit<AdminCollection, 'id'>;

export default function Collections() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useLoad(() => api.listCollections(), []);
  const products = useLoad(() => api.listProducts({ status: 'all', pageSize: 1000, sort: 'name', dir: 'asc' }), []);
  const [edit, setEdit] = useState<{ id?: string; d: Draft } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const names = useMemo(() => new Map(products.data?.rows.map((p) => [p.id, p]) ?? []), [products.data]);

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      await api.saveCollection({ ...edit.d, name: edit.d.name.trim() }, edit.id);
      toast('ok', edit.id ? 'Collection updated' : 'Collection added');
      setEdit(null);
      list.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(c: AdminCollection) {
    if (!(await confirm({ title: `Delete ${c.name}?`, body: 'The collection is removed. Its products are not deleted.', confirm: 'Delete', danger: true }))) return;
    try {
      await api.deleteCollection(c.id);
      toast('ok', 'Collection deleted');
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }
  const d = edit?.d;
  const set = (p: Partial<Draft>) => setEdit((x) => (x ? { ...x, d: { ...x.d, ...p } } : x));
  const visible = (products.data?.rows ?? []).filter((p) => !filter || `${p.name} ${p.sku}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <>
      <PageHeader
        title="Collections"
        sub="Hand-picked groups such as Bridal or New Arrivals. Only active products in a published collection appear on the site."
        actions={can('catalogue.write') && <Button tone="primary" icon={<Plus size={16} />} onClick={() => { setErrors({}); setEdit({ d: { name: '', slug: '', description: '', image_url: null, display_order: (list.data?.length ?? 0) + 1, is_published: false, product_ids: [] } }); }}>Add collection</Button>}
      />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.length ? <Empty title="No collections yet" /> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((c) => (
            <li key={c.id} className="a-card flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-serif text-[22px] leading-tight">{c.name}</p>
                  <p className="text-[12px] text-a-muted">{c.product_ids.length} products · /{c.slug}</p>
                </div>
                <Badge tone={c.is_published ? 'ok' : 'neutral'}>{c.is_published ? 'Published' : 'Hidden'}</Badge>
              </div>
              {c.description && <p className="mt-2 line-clamp-2 text-[13px] text-a-muted">{c.description}</p>}
              <p className="mt-2 line-clamp-2 text-[12.5px]">{c.product_ids.slice(0, 5).map((id) => names.get(id)?.name).filter(Boolean).join(' · ') || '—'}</p>
              <div className="mt-auto flex justify-end gap-1 pt-3">
                {can('catalogue.write') && <Button tone="ghost" icon={<Pencil size={14} />} onClick={() => { setErrors({}); const { id, ...rest } = c; setEdit({ id, d: rest }); }}>Edit</Button>}
                {can('catalogue.delete') && <Button tone="ghost" icon={<Trash2 size={14} />} aria-label={`Delete ${c.name}`} onClick={() => remove(c)} />}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal wide open={!!edit} title={edit?.id ? 'Edit collection' : 'New collection'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={save}>Save</Button></>}>
        {d && (
          <div className="grid gap-4 md:grid-cols-2">
            <TextInput label="Name" value={d.name} error={errors.name} onChange={(e) => set({ name: e.target.value, ...(edit?.id ? {} : { slug: slugify(e.target.value) }) })} />
            <TextInput label="Slug" value={d.slug} error={errors.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase() })} />
            <div className="md:col-span-2"><TextArea label="Description" value={d.description} onChange={(e) => set({ description: e.target.value })} /></div>
            <TextInput label="Display order" type="number" min={0} value={d.display_order} onChange={(e) => set({ display_order: Number(e.target.value) || 0 })} />
            <div className="self-end pb-2"><Toggle label="Published" checked={d.is_published} onChange={(v) => set({ is_published: v })} /></div>
            <div className="md:col-span-2">
              <p className="mb-2 text-[12.5px] font-medium text-a-muted">Products ({d.product_ids.length} selected)</p>
              <input className="a-input mb-2" placeholder="Filter products" aria-label="Filter products" value={filter} onChange={(e) => setFilter(e.target.value)} />
              <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-a-border p-2">
                {visible.map((p) => (
                  <li key={p.id}>
                    <label className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-a-raised">
                      <input type="checkbox" checked={d.product_ids.includes(p.id)} onChange={(e) => set({ product_ids: e.target.checked ? [...d.product_ids, p.id] : d.product_ids.filter((x) => x !== p.id) })} />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-[11.5px] text-a-muted">{p.status}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
