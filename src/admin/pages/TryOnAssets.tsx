import { prepareImage } from '../image';
import { autoFit, oneEarring, removePlainBackground, taperNecklace, toPng } from '../cutout';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api';
import type { AdminProduct } from '../../api';
import { asset as assetUrl } from '../../utils/format';
import { preview } from '../../placement/preview';
import { BRAND_CALIBRATION, assetFromLayer, brandFrameForEditing, defaultPlacement, rowToAsset } from '../../tryon/engine/assets';
import type { TryOnAssetInput, TryOnAssetRow, TryOnEvent } from '../../tryon/engine/assets';
import { NO_ADJUST, draw, layout } from '../../tryon/engine/scene';
import type { TryOnSlot } from '../../tryon/engine/scene';
import { useApi, useSession } from '../session';
import { Badge, Button, Card, Empty, ErrorNote, Modal, PageHeader, Select, TableSkeleton, TextInput, useLoad, useToast } from '../ui';

const KINDS: { slot: TryOnSlot; label: string }[] = [
  { slot: 'earrings', label: 'Earrings' }, { slot: 'necklace', label: 'Necklaces' }, { slot: 'ring', label: 'Rings' },
  { slot: 'bracelet', label: 'Bracelets' }, { slot: 'bangles', label: 'Bangles' },
];
const slotOfCategory = (slug: string): TryOnSlot | null =>
  /ear/.test(slug) ? 'earrings' : /neck|choker|pendant/.test(slug) ? 'necklace' : /bangle/.test(slug) ? 'bangles' : /bracelet/.test(slug) ? 'bracelet' : /ring/.test(slug) ? 'ring' : null;
const EVENT_LABEL: Partial<Record<TryOnEvent, string>> = {
  open: 'Opened try-on', camera_started: 'Live camera started', photo_used: 'Photos used', tried: 'Pieces tried on', added_to_bag: 'Added to bag from try-on',
};

type Status = 'published' | 'draft' | 'brand' | 'missing';
const STATUS: Record<Status, { label: string; tone: 'ok' | 'warn' | 'accent' | 'neutral' }> = {
  published: { label: 'Ready', tone: 'ok' }, draft: { label: 'Draft', tone: 'warn' }, brand: { label: 'Ready (brand photo)', tone: 'accent' }, missing: { label: 'No try-on image', tone: 'neutral' },
};

/** Try-on images for each piece, a live preview on the brand model, and how shoppers use try-on (anonymous counts). */
export default function TryOnAssets() {
  const api = useApi();
  const { can } = useSession();
  const editable = can('catalogue.write');
  const products = useLoad(() => api.listProducts({ status: 'all', pageSize: 500, sort: 'name', dir: 'asc' }), []);
  const cats = useLoad(() => api.listCategories(), []);
  const assets = useLoad(() => api.listTryOnAssets(true), []);
  const overview = useLoad(() => api.tryOnOverview(30), []);
  const [kind, setKind] = useState<TryOnSlot | 'all'>('all');
  const [edit, setEdit] = useState<{ product: AdminProduct; slot: TryOnSlot; row?: TryOnAssetRow } | null>(null);

  const catSlug = useMemo(() => new Map((cats.data ?? []).map((c) => [c.id, c.slug])), [cats.data]);
  const rows = useMemo(() => (products.data?.rows ?? []).filter((p) => p.status !== 'archived').map((p) => {
    const slot = slotOfCategory(catSlug.get(p.category_id) ?? '');
    const row = (assets.data ?? []).find((a) => a.product_id === p.id && (!slot || a.slot === slot));
    const bundled = p.legacy_id ? preview.layers[p.legacy_id]?.some((l) => !slot || l.slot === slot || (slot === 'bangles' && l.slot.startsWith('bangle'))) : false;
    const status: Status = row ? (row.status === 'published' ? 'published' : 'draft') : bundled ? 'brand' : 'missing';
    return { p, slot, row, status };
  }), [products.data, assets.data, catSlug]);
  const shown = rows.filter((r) => kind === 'all' || r.slot === kind);
  const loadErr = products.error ?? assets.error ?? cats.error;

  return (
    <>
      <PageHeader title="Try-On Assets" sub="A transparent image of each piece, placed once on the brand model. Shoppers see published images only; pieces without one stay fully purchasable." />
      {loadErr ? <ErrorNote message={loadErr} onRetry={() => { products.reload(); assets.reload(); cats.reload(); }} /> : !products.data || !assets.data ? <TableSkeleton /> : (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="tryon-readiness">
            {KINDS.map(({ slot, label }) => {
              const all = rows.filter((r) => r.slot === slot);
              const ready = all.filter((r) => r.status === 'published' || r.status === 'brand').length;
              return (
                <button key={slot} type="button" onClick={() => setKind(kind === slot ? 'all' : slot)} aria-pressed={kind === slot}
                  className={`a-card p-4 text-left ${kind === slot ? 'ring-2 ring-a-accent' : ''}`}>
                  <p className="text-[12px] text-a-muted">{label}</p>
                  <p className="mt-1 text-[24px] font-semibold tabular-nums">{ready}<span className="text-[14px] font-normal text-a-muted"> / {all.length} ready</span></p>
                </button>
              );
            })}
          </div>

          <Card title="How shoppers use try-on (last 30 days)">
            {overview.data && overview.data.usage.length ? (
              <ul className="grid gap-2 text-[13px] sm:grid-cols-3 lg:grid-cols-5" data-testid="tryon-usage">
                {(Object.keys(EVENT_LABEL) as TryOnEvent[]).map((e) => (
                  <li key={e} className="rounded-xl border border-a-border p-3"><p className="text-a-muted">{EVENT_LABEL[e]}</p>
                    <p className="text-[20px] font-semibold tabular-nums">{overview.data!.usage.filter((u) => u.event === e).reduce((s, u) => s + u.count, 0)}</p></li>
                ))}
              </ul>
            ) : <p className="text-[13px] text-a-muted">No try-on use recorded yet. Counts are anonymous daily totals: no people, photos or devices are recorded.</p>}
          </Card>

          <div className="a-card overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[13.5px]" data-testid="tryon-table">
              <thead className="text-[12px] text-a-muted uppercase"><tr className="border-b border-a-border"><th className="p-3">Piece</th><th className="p-3">Kind</th><th className="p-3">Try-on</th><th className="p-3">Tried (30 days)</th><th className="p-3" /></tr></thead>
              <tbody>
                {shown.map(({ p, slot, row, status }) => {
                  const u = overview.data?.by_product.find((b) => b.product_id === p.id);
                  return (
                    <tr key={p.id} className="border-b border-a-border last:border-0">
                      <td className="p-3"><span className="flex items-center gap-2">{p.images[0] && <img src={assetUrl(p.images.find((i) => i.kind === 'thumb')?.url ?? p.images[0].url)} alt="" className="h-9 w-9 rounded-lg object-cover" />}{p.name}</span></td>
                      <td className="p-3">{slot ? KINDS.find((k) => k.slot === slot)!.label : '—'}</td>
                      <td className="p-3"><Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge></td>
                      <td className="p-3 tabular-nums">{u?.tried ?? 0}{u?.added ? ` · ${u.added} added` : ''}</td>
                      <td className="p-3 text-right">{editable && <Button tone="ghost" onClick={() => setEdit({ product: p, slot: row?.slot ?? slot ?? 'earrings', row })}>{row ? 'Edit' : status === 'brand' ? 'Customise' : 'Add'}</Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && <Empty title="No pieces here">Choose another kind above.</Empty>}
          </div>
        </div>
      )}
      {edit && <Editor {...edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); assets.reload(); overview.reload(); }} />}
    </>
  );
}

/** Upload, place on the brand model, publish. */
function Editor({ product, slot: startSlot, row, onClose, onSaved }: { product: AdminProduct; slot: TryOnSlot; row?: TryOnAssetRow; onClose: () => void; onSaved: () => void }) {
  const api = useApi();
  const toast = useToast();
  const bundled = product.legacy_id ? preview.layers[product.legacy_id]?.map((l) => assetFromLayer(product.legacy_id!, l)).find((a) => a && (!row || a.slot === row.slot)) ?? null : null;
  const [a, setA] = useState<TryOnAssetInput>(() => row
    ? { product_id: row.product_id, slot: row.slot, image_url: row.image_url, image_left_url: row.image_left_url, aspect: row.aspect, scale: row.scale, dx: row.dx, dy: row.dy, rot: row.rot, status: row.status, notes: row.notes }
    : bundled ? { product_id: product.id, slot: bundled.slot, image_url: bundled.src, image_left_url: null, aspect: bundled.aspect, scale: bundled.scale, dx: bundled.dx, dy: bundled.dy, rot: bundled.rot ?? 0, status: 'draft', notes: '' }
    : { product_id: product.id, slot: startSlot, image_url: '', image_left_url: null, aspect: 1, ...defaultPlacement(startSlot, 1), status: 'draft', notes: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<TryOnAssetInput>) => setA((x) => ({ ...x, ...p }));

  async function upload(file: File | undefined) {
    if (!file) return;
    setWarn(null);
    if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) { setErrors({ image_url: 'Use a PNG, WebP or JPEG photo' }); return; }
    setBusy('Uploading…');
    try {
      // big photos are made smaller first (see-through parts are kept)
      let img = await prepareImage(file, 'jewellery');
      const bmp = await createImageBitmap(img.blob);
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(bmp, 0, 0);
      bmp.close();
      // not see-through yet: remove a plain background here, in the browser, and place it on her
      let pixels = x.getImageData(0, 0, c.width, c.height);
      const cut = removePlainBackground(pixels);
      if ('error' in cut) {
        setWarn(`${cut.error} The photo was kept as it is, so it may show a box around the piece.`);
      } else if (!cut.wasTransparent) {
        setBusy('Removing the background…');
        pixels = a.slot === 'earrings' ? oneEarring(cut.data) : cut.data;
        img = await prepareImage(new File([await toPng(a.slot === 'necklace' ? taperNecklace(pixels) : pixels)], 'try-on.png', { type: 'image/png' }), 'jewellery');
        setWarn('The background was removed automatically. Check the preview, then publish.');
      }
      const m = await api.uploadMedia(img.blob, { name: `${product.name} try-on`, kind: 'jewellery', alt: `${product.name} try-on cut-out`, width: img.width, height: img.height, type: img.type });
      const fit = autoFit(a.slot, pixels);
      set({ image_url: m.url, aspect: fit.aspect, ...(row || bundled ? {} : { scale: fit.scale, dx: fit.dx, dy: fit.dy, rot: fit.rot }) });
    } catch (e) {
      setErrors({ image_url: (e as Error).message });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }
  async function save(status: 'draft' | 'published') {
    setBusy(status === 'published' ? 'Publishing…' : 'Saving…');
    try {
      await api.saveTryOnAsset({ ...a, status }, row?.id);
      toast('ok', status === 'published' ? 'Published: shoppers can try it on' : 'Saved as draft');
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    if (!row) return;
    setBusy('Removing…');
    try { await api.deleteTryOnAsset(row.id); toast('ok', 'Try-on image removed'); onSaved(); } catch (e) { toast('error', (e as Error).message); } finally { setBusy(null); }
  }

  const slider = (label: string, key: 'scale' | 'dx' | 'dy' | 'rot', min: number, max: number, step: number) => (
    <label className="grid gap-1 text-[12.5px]">{label}
      <input type="range" min={min} max={max} step={step} value={a[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} aria-label={label} />
    </label>
  );

  return (
    <Modal wide open title={`Try-on · ${product.name}`} onClose={onClose}
      footer={<>
        {row && <Button tone="ghost" busy={busy === 'Removing…'} onClick={remove}>Remove</Button>}
        <Button onClick={onClose}>Cancel</Button>
        <Button busy={busy === 'Saving…'} disabled={!a.image_url} onClick={() => save('draft')}>Save draft</Button>
        <Button tone="primary" busy={busy === 'Publishing…'} disabled={!a.image_url} onClick={() => save('published')}>Publish</Button>
      </>}>
      <div className="grid gap-4 md:grid-cols-[1fr_280px]" data-testid="tryon-editor">
        <Preview a={a} productId={product.id} />
        <div className="grid content-start gap-3">
          <Select label="Kind" value={a.slot} onChange={(e) => set({ slot: e.target.value as TryOnSlot, ...defaultPlacement(e.target.value as TryOnSlot, a.aspect) })}>
            {KINDS.map((k) => <option key={k.slot} value={k.slot}>{k.label}</option>)}
          </Select>
          <div>
            <Button onClick={() => fileRef.current?.click()} busy={busy === 'Uploading…'}>{a.image_url ? 'Replace image' : 'Upload transparent image'}</Button>
            <input ref={fileRef} type="file" accept="image/png,image/webp,image/jpeg" className="hidden" aria-label="Try-on image" onChange={(e) => void upload(e.target.files?.[0])} />
            <p className="mt-1 text-[11.5px] text-a-muted">Any photo of the piece on a plain background: the background is removed and the piece is placed on her automatically. Large photos are made smaller. {a.slot === 'earrings' ? 'One earring (worn on her right ear); the other ear is mirrored.' : 'Photographed straight on.'}</p>
            {errors.image_url && <p className="text-[12.5px] text-a-danger">{errors.image_url}</p>}
            {warn && <p className="mt-1 text-[12.5px] text-a-warn" role="alert">{warn}</p>}
          </div>
          {slider('Size', 'scale', a.slot === 'ring' || a.slot === 'bracelet' || a.slot === 'bangles' ? 0.3 : 0.05, a.slot === 'ring' || a.slot === 'bracelet' || a.slot === 'bangles' ? 4 : 2, 0.005)}
          {slider('Left / right', 'dx', -1.5, 1.5, 0.005)}
          {slider('Up / down', 'dy', -1.5, 1.5, 0.005)}
          {slider('Rotate', 'rot', -3.14, 3.14, 0.01)}
          <TextInput label="Notes for staff (optional)" maxLength={300} value={a.notes} error={errors.notes} onChange={(e) => set({ notes: e.target.value })} />
          <p className="text-[11.5px] text-a-muted">Sizes are relative to the face (earrings, necklaces) or the hand (rings, bracelets), so the piece scales to every shopper. It is a visual preview, not a measurement.</p>
        </div>
      </div>
    </Modal>
  );
}

/** The brand model wearing the piece as it is being placed. */
function Preview({ a, productId }: { a: TryOnAssetInput; productId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => { const i = new Image(); i.onload = () => setBase(i); i.src = assetUrl(preview.image); }, []);
  useEffect(() => {
    if (!a.image_url) { setImg(null); return; }
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => setImg(i);
    i.src = assetUrl(a.image_url);
  }, [a.image_url]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !base) return;
    const w = base.naturalWidth, h = base.naturalHeight;
    c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    x.drawImage(base, 0, 0);
    if (!img) return;
    const frame = brandFrameForEditing(w / BRAND_CALIBRATION.width, h / BRAND_CALIBRATION.height);
    const asset = rowToAsset(a, productId);
    draw(x, layout([{ asset, adjust: NO_ADJUST }], frame), new Map([[asset.src, img]]));
  }, [base, img, a, productId]);
  return <canvas ref={ref} className="w-full rounded-2xl bg-a-surface" aria-label="Preview on the brand model" data-testid="tryon-preview" />;
}
