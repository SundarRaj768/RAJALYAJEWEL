import { UploadButton } from './Media';
import { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { ApiError } from '../../api';
import type { AdminCategory } from '../../api';
import { slugify } from '../../domain/rules';
import { useApi, useSession } from '../session';
import { Badge, Button, Empty, ErrorNote, Modal, PageHeader, TableSkeleton, TextArea, TextInput, Toggle, useConfirm, useLoad, useToast } from '../ui';

type Draft = Omit<AdminCategory, 'id' | 'product_count'>;
const blank = (order: number): Draft => ({ name: '', slug: '', description: '', icon: null, image_url: null, display_order: order, is_active: true });

export default function Categories() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useLoad(() => api.listCategories(), []);
  const [edit, setEdit] = useState<{ id?: string; d: Draft } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      await api.saveCategory({ ...edit.d, name: edit.d.name.trim() }, edit.id);
      toast('ok', edit.id ? 'Category updated' : 'Category added');
      setEdit(null);
      list.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(c: AdminCategory) {
    if (!(await confirm({ title: `Delete ${c.name}?`, body: c.product_count ? `This category still has ${c.product_count} product(s). Move them first.` : 'The category will be removed. This can be restored by the owner from the database if needed.', confirm: 'Delete', danger: true }))) return;
    try {
      await api.deleteCategory(c.id);
      toast('ok', 'Category deleted');
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }
  const d = edit?.d;
  const set = (p: Partial<Draft>) => setEdit((x) => (x ? { ...x, d: { ...x.d, ...p } } : x));

  return (
    <>
      <PageHeader
        title="Categories"
        sub="Categories group products in the showroom and the studio. Hidden categories stay off the website."
        actions={can('catalogue.write') && <Button tone="primary" icon={<Plus size={16} />} onClick={() => { setErrors({}); setEdit({ d: blank((list.data?.length ?? 0) + 1) }); }}>Add category</Button>}
      />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      <div className="a-card overflow-hidden">
        {list.loading && !list.data ? <div className="p-4"><TableSkeleton /></div> : !list.data?.length ? <div className="p-4"><Empty title="No categories yet" /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[13.5px]">
              <thead className="border-b border-a-border bg-a-raised text-[12px] text-a-muted"><tr><th className="px-4 py-3 font-medium">Order</th><th className="font-medium">Name</th><th className="font-medium">Slug</th><th className="font-medium">Products</th><th className="font-medium">Visibility</th><th /></tr></thead>
              <tbody className="divide-y divide-a-border">
                {list.data.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 tabular-nums text-a-muted">{c.display_order}</td>
                    <td className="font-medium">{c.name}</td>
                    <td className="text-a-muted">{c.slug}</td>
                    <td className="tabular-nums">{c.product_count}</td>
                    <td><Badge tone={c.is_active ? 'ok' : 'neutral'}>{c.is_active ? 'Shown' : 'Hidden'}</Badge></td>
                    <td className="px-3 text-right whitespace-nowrap">
                      {can('catalogue.write') && <button type="button" aria-label={`Edit ${c.name}`} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-accent-soft hover:text-a-accent" style={{ display: 'inline-grid' }} onClick={() => { setErrors({}); const { id, product_count: _pc, ...rest } = c; void _pc; setEdit({ id, d: rest }); }}><Pencil size={15} /></button>}
                      {can('catalogue.delete') && <button type="button" aria-label={`Delete ${c.name}`} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-danger/10 hover:text-a-danger" style={{ display: 'inline-grid' }} onClick={() => remove(c)}><Trash2 size={15} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!edit} title={edit?.id ? 'Edit category' : 'New category'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={save}>Save</Button></>}>
        {d && (
          <div className="grid gap-4">
            <TextInput label="Name" value={d.name} error={errors.name} onChange={(e) => set({ name: e.target.value, ...(edit?.id ? {} : { slug: slugify(e.target.value) }) })} />
            <TextInput label="Slug" value={d.slug} error={errors.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase() })} />
            <TextArea label="Description" value={d.description} onChange={(e) => set({ description: e.target.value })} />
            <div>
              <p className="mb-1.5 text-[13px] font-medium">Cover photo (optional)</p>
              <p className="mb-2 text-[12.5px] text-a-muted">Shown on the "Shop by category" tile. Without one, the newest piece's photo is used.</p>
              {d.image_url && (
                <div className="relative mb-2 w-32 overflow-hidden rounded-xl bg-a-raised">
                  <img src={d.image_url} alt="" className="aspect-[3/4] w-full object-cover" data-testid="category-photo" />
                  <button type="button" aria-label="Remove cover photo" onClick={() => set({ image_url: null })} className="absolute top-1.5 right-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/55 text-white"><X size={15} /></button>
                </div>
              )}
              <UploadButton kind="showroom" label={d.image_url ? 'Change cover photo' : 'Upload cover photo'} onDone={(ms) => ms[0] && set({ image_url: ms[0].url })} />
            </div>
            <TextInput label="Display order" type="number" min={0} value={d.display_order} onChange={(e) => set({ display_order: Number(e.target.value) || 0 })} />
            <Toggle label="Show on the website" checked={d.is_active} onChange={(v) => set({ is_active: v })} />
          </div>
        )}
      </Modal>
    </>
  );
}
