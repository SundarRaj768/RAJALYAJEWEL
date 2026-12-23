import { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ApiError } from '../../api/types';
import type { Banner, BannerInput } from '../../api/types';
import { bannerState, bannerTarget } from '../../domain/banners';
import { useApi, useSession } from '../session';
import { Badge, Button, Empty, ErrorNote, Modal, PageHeader, Select, Skeleton, TextArea, TextInput, Toggle, useConfirm, useLoad, useToast } from '../ui';
import { UploadButton } from './Media';

const STATE = {
  live: { label: 'Showing now', tone: 'ok' },
  scheduled: { label: 'Starts later', tone: 'accent' },
  ended: { label: 'Ended', tone: 'warn' },
  draft: { label: 'Hidden', tone: 'neutral' },
} as const;

const blank = (order: number): BannerInput => ({ title: '', subtitle: '', image_url: null, link_url: null, status: 'published', starts_at: null, ends_at: null, display_order: order });

// dates are picked as Indian dates: the banner starts at the beginning of the start day and ends after the end day
const toDay = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '');
const fromDay = (day: string, end = false) => (day ? new Date(`${day}T${end ? '23:59:59' : '00:00:00'}+05:30`).toISOString() : null);
const showDay = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

export default function Banners() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useLoad(() => api.listBanners(), []);
  const cats = useLoad(() => api.listCategories(), []);
  const prods = useLoad(() => api.listProducts({ status: 'active', sort: 'name', dir: 'asc', page: 1, pageSize: 500 }), []);
  const [edit, setEdit] = useState<{ id?: string; d: BannerInput } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const write = can('catalogue.write');
  const rows = list.data ?? [];

  const siteId = (p: { legacy_id: string | null; slug: string }) => p.legacy_id ?? p.slug;
  const linkLabel = (link: string | null) => {
    const t = bannerTarget(link);
    if (!t) return 'No link';
    if (t.kind === 'shop') return `Category: ${cats.data?.find((c) => c.slug === t.id)?.name ?? t.id}`;
    return `Piece: ${prods.data?.rows.find((p) => siteId(p) === t.id)?.name ?? t.id}`;
  };

  async function save() {
    if (!edit) return;
    setBusy(true);
    setErrors({});
    try {
      await api.saveBanner(edit.d, edit.id);
      toast('ok', edit.id ? 'Banner saved' : 'Banner added');
      setEdit(null);
      list.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields as Record<string, string>);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function move(b: Banner, dir: -1 | 1) {
    const i = rows.findIndex((x) => x.id === b.id);
    const other = rows[i + dir];
    if (!other) return;
    try {
      // swap places (numbered 1, 2, 3… so the order is always clear)
      const order = rows.map((x) => x.id);
      [order[i], order[i + dir]] = [order[i + dir], order[i]];
      for (const [k, id] of order.entries()) {
        const x = rows.find((r) => r.id === id)!;
        if (x.display_order !== k + 1) {
          const { id: _id, ...rest } = x;
          void _id;
          await api.saveBanner({ ...rest, display_order: k + 1 }, id);
        }
      }
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }

  async function remove(b: Banner) {
    if (!(await confirm({ title: `Delete "${b.title}"?`, body: 'The banner is removed from the shop for good. The photo stays in the media library.', confirm: 'Delete', danger: true }))) return;
    try {
      await api.deleteBanner(b.id);
      toast('ok', 'Banner deleted');
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }

  const d = edit?.d;
  const set = (p: Partial<BannerInput>) => setEdit((e) => (e ? { ...e, d: { ...e.d, ...p } } : e));

  return (
    <>
      <PageHeader
        title="Banners"
        sub="The photo slider at the top of the shop. Each banner can open a piece or a category. Shown one by one, in this order."
        actions={write && <Button tone="primary" icon={<Plus size={16} />} onClick={() => { setErrors({}); setEdit({ d: blank(rows.length + 1) }); }}>Add banner</Button>}
      />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data ? (
        <div className="grid gap-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
      ) : rows.length === 0 ? (
        <Empty title="No banners yet" action={write && <Button tone="primary" icon={<Plus size={16} />} onClick={() => setEdit({ d: blank(1) })}>Add your first banner</Button>}>
          Add a model photo or a festival offer. It shows at the top of the shop and leads to the piece or category you pick.
        </Empty>
      ) : (
        <ul className="grid gap-3" data-testid="banner-list">
          {rows.map((b, i) => {
            const st = STATE[bannerState(b)];
            return (
              <li key={b.id} className="a-card flex items-center gap-3 p-3" data-testid="banner-row">
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-a-raised sm:h-24 sm:w-40">
                  {b.image_url ? <img src={b.image_url} alt="" className="h-full w-full object-cover object-[50%_22%]" /> : <span className="grid h-full place-items-center text-a-muted"><ImagePlus size={20} /></span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{b.title}</p>
                  <p className="mt-0.5 truncate text-[12.5px] text-a-muted">{linkLabel(b.link_url)}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-a-muted">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {(b.starts_at || b.ends_at) && <span>{b.starts_at ? showDay(b.starts_at) : 'Now'} → {b.ends_at ? showDay(b.ends_at) : 'no end'}</span>}
                  </p>
                </div>
                {write && (
                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                    <button type="button" aria-label={`Move ${b.title} up`} disabled={i === 0} onClick={() => move(b, -1)} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-raised disabled:opacity-30"><ArrowUp size={16} /></button>
                    <button type="button" aria-label={`Move ${b.title} down`} disabled={i === rows.length - 1} onClick={() => move(b, 1)} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-raised disabled:opacity-30"><ArrowDown size={16} /></button>
                    <button type="button" aria-label={`Edit ${b.title}`} onClick={() => { setErrors({}); const { id, ...rest } = b; setEdit({ id, d: rest }); }} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-accent-soft hover:text-a-accent"><Pencil size={15} /></button>
                    {can('catalogue.delete') && <button type="button" aria-label={`Delete ${b.title}`} onClick={() => remove(b)} className="grid h-9 w-9 place-items-center rounded-full text-a-muted hover:bg-a-danger/10 hover:text-a-danger"><Trash2 size={15} /></button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={!!edit} title={edit?.id ? 'Edit banner' : 'New banner'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={save}>Save banner</Button></>}>
        {d && (
          <div className="grid gap-4">
            <div>
              <p className="mb-1.5 text-[13px] font-medium">Photo</p>
              {d.image_url ? (
                <div className="relative overflow-hidden rounded-2xl bg-a-raised">
                  <img src={d.image_url} alt="" className="aspect-[4/5] w-full object-cover object-[50%_22%] sm:aspect-[16/10]" data-testid="banner-photo" />
                  <button type="button" aria-label="Remove photo" onClick={() => set({ image_url: null })} className="absolute top-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white"><X size={16} /></button>
                </div>
              ) : (
                <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-a-border p-6 text-center text-[13px] text-a-muted">
                  <ImagePlus size={22} />
                  <span>A tall photo looks best on phones (faces near the top stay in view).</span>
                </div>
              )}
              <div className="mt-2"><UploadButton kind="showroom" label={d.image_url ? 'Change photo' : 'Upload photo'} onDone={(ms) => ms[0] && set({ image_url: ms[0].url })} /></div>
              {errors.image_url && <p className="mt-1 text-[12.5px] text-a-danger" role="alert">{errors.image_url}</p>}
            </div>
            <TextInput label="Title" value={d.title} maxLength={120} error={errors.title} placeholder="New: Teardrop Emerald Set" onChange={(e) => set({ title: e.target.value })} />
            <TextArea label="Line under the title (optional)" value={d.subtitle} maxLength={240} error={errors.subtitle} placeholder="Handcrafted · ₹699" onChange={(e) => set({ subtitle: e.target.value })} />
            <Select label="Shop now opens" value={d.link_url ?? ''} error={errors.link_url} hint="The piece or category shown in the photo" onChange={(e) => set({ link_url: e.target.value || null })}>
              <option value="">No button</option>
              <optgroup label="A piece">
                {(prods.data?.rows ?? []).map((p) => <option key={p.id} value={`#/product/${siteId(p)}`}>{p.name}</option>)}
              </optgroup>
              <optgroup label="A category">
                {(cats.data ?? []).filter((c) => c.is_active).map((c) => <option key={c.id} value={`#/shop/${c.slug}`}>{c.name}</option>)}
              </optgroup>
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <TextInput label="Show from (optional)" type="date" value={toDay(d.starts_at)} onChange={(e) => set({ starts_at: fromDay(e.target.value) })} />
              <TextInput label="Show until (optional)" type="date" value={toDay(d.ends_at)} error={errors.ends_at} onChange={(e) => set({ ends_at: fromDay(e.target.value, true) })} />
            </div>
            <Toggle label="Show on the shop" checked={d.status === 'published'} onChange={(v) => set({ status: v ? 'published' : 'draft' })} hint="Turn off to keep the banner without showing it" />
            <p className="rounded-xl bg-a-raised p-3 text-[12.5px] text-a-muted">Only show pieces that are in the shop, so customers find what they see.</p>
          </div>
        )}
      </Modal>
    </>
  );
}
