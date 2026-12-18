import { prepareImage } from '../image';
import { autoFit, makeTryOn, oneEarring, removePlainBackground, taperNecklace, toPng } from '../cutout';
import { AiFinish } from '../AiFinish';
import type { FinishInputs } from '../AiFinish';
import { NO_BEND, bendImage, bentPlacement, chainHandles, isBent } from '../bend';
import type { Bend, Pt } from '../bend';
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
  // the placement as it was when the editor opened, for "Undo changes"
  const [opened] = useState(a);
  const mainPhoto = product.images.find((i) => i.kind === 'main')?.url ?? null;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<TryOnAssetInput>) => setA((x) => ({ ...x, ...p }));
  // how far each chain end is pulled (necklaces); saved into a new image on save
  // kept with the image it was made on: a new image or another kind starts straight
  const [bendOf, setBendOf] = useState<{ url: string; b: Bend }>({ url: '', b: NO_BEND });
  const bend = bendOf.url === a.image_url && a.slot === 'necklace' ? bendOf.b : NO_BEND;
  const setBend = (b: Bend) => setBendOf({ url: a.image_url, b });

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
  /** The bent chain as its own see-through image, placed so the unbent parts stay where they were. */
  async function bakeBend(): Promise<TryOnAssetInput> {
    const src = new Image();
    src.crossOrigin = 'anonymous';
    src.src = assetUrl(a.image_url);
    await src.decode();
    const { canvas, pad } = bendImage(src, chainHandles(src), bend);
    const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('The bent chain could not be saved'))), 'image/png'));
    const img = await prepareImage(new File([blob], 'try-on-bent.png', { type: 'image/png' }), 'jewellery');
    const m = await api.uploadMedia(img.blob, { name: `${product.name} try-on`, kind: 'jewellery', alt: `${product.name} try-on cut-out`, width: img.width, height: img.height, type: img.type });
    return { ...a, image_url: m.url, ...bentPlacement(a, src.naturalWidth, pad, canvas.width, canvas.height) };
  }
  /** Starts again from the product's own photo: background removed, chain drawn in, placed on her. */
  async function remake() {
    if (!mainPhoto) return;
    setWarn(null);
    setBusy('Making…');
    try {
      const t = await makeTryOn(assetUrl(mainPhoto), a.slot);
      const img = await prepareImage(new File([t.png], 'try-on.png', { type: 'image/png' }), 'jewellery');
      const m = await api.uploadMedia(img.blob, { name: `${product.name} try-on`, kind: 'jewellery', alt: `${product.name} try-on cut-out`, width: img.width, height: img.height, type: img.type });
      set({ image_url: m.url, image_left_url: null, ...t.fit });
      setWarn('Made again from the product photo. Check it, then publish.');
    } catch (e) {
      setErrors({ image_url: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }
  async function save(status: 'draft' | 'published') {
    setBusy(status === 'published' ? 'Publishing…' : 'Saving…');
    try {
      let out = a;
      if (a.slot === 'necklace' && isBent(bend)) {
        out = await bakeBend();
        setA(out);
        setBend(NO_BEND);
      }
      await api.saveTryOnAsset({ ...out, status }, row?.id);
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
        <Preview a={a} productId={product.id} onPlace={set} bend={bend} onBend={setBend} />
        <div className="grid content-start gap-3">
          <Select label="Kind" value={a.slot} onChange={(e) => set({ slot: e.target.value as TryOnSlot, ...defaultPlacement(e.target.value as TryOnSlot, a.aspect) })}>
            {KINDS.map((k) => <option key={k.slot} value={k.slot}>{k.label}</option>)}
          </Select>
          <div>
            <Button onClick={() => fileRef.current?.click()} busy={busy === 'Uploading…'}>{a.image_url ? 'Replace image' : 'Upload transparent image'}</Button>
            <input ref={fileRef} type="file" accept="image/png,image/webp,image/jpeg" className="hidden" aria-label="Try-on image" onChange={(e) => void upload(e.target.files?.[0])} />
            <p className="mt-1 text-[11.5px] text-a-muted">Any photo of the piece on a plain background: the background is removed and the piece is placed on her automatically. Large photos are made smaller. {a.slot === 'earrings' ? 'One earring (worn on her right ear); the other ear is mirrored.' : 'Photographed straight on.'}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {mainPhoto && <Button tone="ghost" busy={busy === 'Making…'} onClick={() => void remake()}>Make again from product photo</Button>}
              <Button tone="ghost" disabled={JSON.stringify(opened) === JSON.stringify(a) && !isBent(bend)} onClick={() => { setA(opened); setBend(NO_BEND); setWarn(null); }}>Undo changes</Button>
            </div>
            {errors.image_url && <p className="text-[12.5px] text-a-danger">{errors.image_url}</p>}
            {warn && <p className="mt-1 text-[12.5px] text-a-warn" role="alert">{warn}</p>}
          </div>
          {slider('Size', 'scale', ...sizeRange(a.slot), 0.005)}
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

type Place = Pick<TryOnAssetInput, 'scale' | 'dx' | 'dy' | 'rot'>;
const sizeRange = (slot: TryOnSlot): [number, number] => (slot === 'ring' || slot === 'bracelet' || slot === 'bangles' ? [0.3, 4] : [0.05, 2]);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * The model wearing the piece as it is being placed. The piece is moved by dragging it with a
 * finger or the mouse, sized and turned with two fingers (or the mouse wheel and the buttons
 * below), and nudged with the arrow keys. "Close up" shows just the face and neck (or the hand).
 */
function Preview({ a, productId, onPlace, bend, onBend }: { a: TryOnAssetInput; productId: string; onPlace: (p: Partial<Place>) => void; bend: Bend; onBend: (b: Bend) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [close, setClose] = useState(true);
  const [finish, setFinish] = useState(false);
  // necklaces: either the whole piece moves, or its dots reshape the chain (one at a time, so a tap never does the wrong thing)
  const [mode, setMode] = useState<'move' | 'shape'>('move');
  const api = useApi();
  // the latest placement, updated at once so quick drags never lose a step between renders
  const live = useRef(a);
  useEffect(() => { live.current = a; }, [a]);
  const place = (p: Partial<Place>) => { live.current = { ...live.current, ...p }; onPlace(p); };
  useEffect(() => { const i = new Image(); i.onload = () => setBase(i); i.src = assetUrl(preview.image); }, []);
  useEffect(() => {
    if (!a.image_url) { setImg(null); return; }
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => setImg(i);
    i.src = assetUrl(a.image_url);
  }, [a.image_url]);

  const bw = base?.naturalWidth ?? BRAND_CALIBRATION.width, bh = base?.naturalHeight ?? BRAND_CALIBRATION.height;
  const frame = useMemo(() => brandFrameForEditing(bw / BRAND_CALIBRATION.width, bh / BRAND_CALIBRATION.height), [bw, bh]);
  const opsFor = (p: TryOnAssetInput) => layout([{ asset: rowToAsset(p, productId), adjust: NO_ADJUST }], frame);

  // necklaces: dots along the chain can each be pulled on their own; the chain is drawn reshaped as they move
  const bendable = a.slot === 'necklace' && !!img;
  const handles = useMemo(() => (bendable && img ? chainHandles(img) : null), [bendable, img]);
  const bent = useMemo(() => (bendable && img && handles && isBent(bend) ? bendImage(img, handles, bend) : null), [bendable, img, handles, bend]);
  const bendRef = useRef(bend);
  useEffect(() => { bendRef.current = bend; }, [bend]);
  /** what is drawn: the bent image and its placement, or the image as it is */
  const shown = useMemo(() => {
    if (!img) return null;
    if (!bent) return { a, src: img as CanvasImageSource, w: img.naturalWidth, h: img.naturalHeight, pad: { x: 0, top: 0, bottom: 0 } };
    return { a: { ...a, ...bentPlacement(a, img.naturalWidth, bent.pad, bent.canvas.width, bent.canvas.height) }, src: bent.canvas as CanvasImageSource, w: bent.canvas.width, h: bent.canvas.height, pad: bent.pad };
  }, [img, bent, a]);
  /** where the dots are on the photo (each dot is exactly where it was pulled to) */
  const dots = useMemo((): Pt[] | null => {
    if (!handles || !shown || mode !== 'shape') return null;
    const o = layout([{ asset: rowToAsset(shown.a, productId), adjust: NO_ADJUST }], frame)[0];
    if (!o) return null;
    const k = o.w / shown.w, cos = Math.cos(o.rotation), sin = Math.sin(o.rotation);
    const at = (p: Pt, d: Pt): Pt => {
      const lx = (p.x + d.x + shown.pad.x - shown.w / 2) * k, ly = (p.y + d.y + shown.pad.top) * k;
      return { x: o.x + lx * cos - ly * sin, y: o.y + lx * sin + ly * cos };
    };
    return handles.map((h, i) => at(h, bend[i] ?? { x: 0, y: 0 }));
  }, [handles, shown, bend, frame, productId, mode]);

  // the part of the photo shown: around her neck and face, or her hand, when close up
  const view = useMemo(() => {
    if (!close) return { x: 0, y: 0, w: bw, h: bh };
    const fh = frame.face?.faceHeight ?? bh / 4;
    const hand = a.slot === 'ring' || a.slot === 'bracelet' || a.slot === 'bangles';
    const c = hand && frame.hands[0] ? frame.hands[0].wrist : frame.neck ?? { x: bw / 2, y: bh / 2 };
    const w = Math.min(bw, fh * (hand ? 1.8 : a.slot === 'necklace' ? 2.0 : 2.6)), h = Math.min(bh, w * 1.15);
    const cy = hand ? c.y - h * 0.25 : c.y - h * 0.22;
    return { x: clamp(c.x - w / 2, 0, bw - w), y: clamp(cy - h / 2 + h * 0.1, 0, bh - h), w, h };
  }, [close, bw, bh, frame, a.slot]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !base) return;
    c.width = Math.round(view.w); c.height = Math.round(view.h);
    const x = c.getContext('2d')!;
    x.setTransform(1, 0, 0, 1, -view.x, -view.y);
    x.drawImage(base, 0, 0);
    if (!img || !shown) return;
    const asset = rowToAsset(shown.a, productId);
    draw(x, layout([{ asset, adjust: NO_ADJUST }], frame), new Map([[asset.src, shown.src as HTMLImageElement]]));
    if (dots) {
      const r = (view.w / Math.max(1, c.getBoundingClientRect().width || view.w)) * 8;
      for (const d of dots) {
        x.beginPath(); x.arc(d.x, d.y, r, 0, Math.PI * 2);
        x.fillStyle = 'rgba(255,255,255,0.35)'; x.fill();
        x.lineWidth = r * 0.4; x.strokeStyle = '#a3546f'; x.stroke();
        x.beginPath(); x.arc(d.x, d.y, r * 0.25, 0, Math.PI * 2); x.fillStyle = '#a3546f'; x.fill();
      }
    }
  }, [base, img, shown, productId, frame, view, dots]);

  // how the piece's top-centre moves on the photo for a small change of dx or dy (works for every kind)
  function move(px: number, py: number) {
    const p = live.current;
    const o = opsFor(p)[0], ox = opsFor({ ...p, dx: p.dx + 0.05 })[0], oy = opsFor({ ...p, dy: p.dy + 0.05 })[0];
    if (!o || !ox || !oy) return;
    const a11 = (ox.x - o.x) / 0.05, a21 = (ox.y - o.y) / 0.05, a12 = (oy.x - o.x) / 0.05, a22 = (oy.y - o.y) / 0.05;
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-6) return;
    const ddx = (a22 * px - a12 * py) / det, ddy = (-a21 * px + a11 * py) / det;
    place({ dx: r3(clamp(p.dx + ddx, -1.5, 1.5)), dy: r3(clamp(p.dy + ddy, -1.5, 1.5)) });
  }
  // centre of the piece, as shares of the view (for tests and screen readers' sake, read from the canvas)
  const pieceOp = shown ? layout([{ asset: rowToAsset(shown.a, productId), adjust: NO_ADJUST }], frame)[0] : undefined;
  const pieceAt = pieceOp ? [r3((pieceOp.x - view.x) / view.w), r3((pieceOp.y + (pieceOp.h / 2) * Math.cos(pieceOp.rotation) - view.y) / view.h)] : null;
  /** our picture of her wearing the piece, and the piece alone, small enough for the free AI finish */
  async function finishInputs(): Promise<FinishInputs> {
    if (!base || !shown) throw new Error('Upload the piece first');
    const fit = (w: number, h: number, max: number) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.round(w * k), Math.round(h * k)]; };
    const full = document.createElement('canvas');
    full.width = base.naturalWidth; full.height = base.naturalHeight;
    const fx = full.getContext('2d')!;
    fx.drawImage(base, 0, 0);
    const asset = rowToAsset(shown.a, productId);
    draw(fx, layout([{ asset, adjust: NO_ADJUST }], brandFrameForEditing(1, 1)), new Map([[asset.src, shown.src as HTMLImageElement]]));
    const shrink = (src: CanvasImageSource, w: number, h: number, max: number, white: boolean) => {
      const [cw, ch] = fit(w, h, max);
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      const x = c.getContext('2d')!;
      if (white) { x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); }
      x.drawImage(src, 0, 0, cw, ch);
      return c;
    };
    const blob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made'))), 'image/jpeg', 0.9));
    return {
      scene: await blob(shrink(full, full.width, full.height, 508, false)),
      piece: await blob(shrink(shown.src, shown.w, shown.h, 508, true)),
      before: shrink(full, full.width, full.height, 900, false).toDataURL('image/jpeg', 0.88),
    };
  }

  /** whether a point on the photo is on the piece (its drawn box, plus a margin) */
  function onPiece(p: Pt, margin: number) {
    const o = shown && opsFor(shown.a)[0];
    if (!o) return false;
    const cos = Math.cos(-o.rotation), sin = Math.sin(-o.rotation);
    const lx = (p.x - o.x) * cos - (p.y - o.y) * sin, ly = (p.x - o.x) * sin + (p.y - o.y) * cos;
    return Math.abs(lx) <= o.w / 2 + margin && ly >= -margin && ly <= o.h + margin;
  }
  /** pulls one dot by a move on the photo (turned back into the image's own pixels) */
  function pull(i: number, px: number, py: number) {
    const o = shown && opsFor(shown.a)[0];
    if (!o || !shown) return;
    const k = o.w / shown.w, cos = Math.cos(-o.rotation), sin = Math.sin(-o.rotation);
    const ix = (px * cos - py * sin) / k, iy = (px * sin + py * cos) / k;
    const b = bendRef.current, lim = (img?.naturalWidth ?? 1000) * 0.6;
    const next = (handles ?? []).map((_, j) => b[j] ?? { x: 0, y: 0 });
    next[i] = { x: clamp(next[i].x + ix, -lim, lim), y: clamp(next[i].y + iy, -lim, lim) };
    bendRef.current = next;
    onBend(next);
  }
  const resize = (k: number) => { const p = live.current; const [lo, hi] = sizeRange(p.slot); place({ scale: r3(clamp(p.scale * k, lo, hi)) }); };
  const turn = (d: number) => { const p = live.current; place({ rot: r3(clamp(p.rot + d, -3.14, 3.14)) }); };

  // pointers: one moves the piece, two size and turn it
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; ang: number; scale: number; rot: number } | null>(null);
  // what the finger holds: a chain end, the whole piece, or nothing (pressing beside the piece does nothing)
  const grab = useRef<number | 'move' | null>(null);
  const toPhoto = (e: React.PointerEvent | React.WheelEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: view.x + ((e.clientX - r.left) / r.width) * view.w, y: view.y + ((e.clientY - r.top) / r.height) * view.h };
  };
  const two = () => { const [p, q] = [...pts.current.values()]; return { d: Math.hypot(q.x - p.x, q.y - p.y), ang: Math.atan2(q.y - p.y, q.x - p.x) }; };
  function down(e: React.PointerEvent) {
    if (!img) return;
    ref.current!.setPointerCapture(e.pointerId);
    const p = toPhoto(e);
    pts.current.set(e.pointerId, p);
    if (pts.current.size === 1) {
      const css = view.w / ref.current!.getBoundingClientRect().width;
      // the nearest dot within reach, else the piece itself
      let best = -1, bd = css * 34;
      (dots ?? []).forEach((d, i) => { const dd = Math.hypot(p.x - d.x, p.y - d.y); if (dd <= bd) { bd = dd; best = i; } });
      grab.current = dots ? (best >= 0 ? best : null) : onPiece(p, css * 24) ? 'move' : null;
    }
    if (pts.current.size === 2) { grab.current = null; const t = two(); pinch.current = { ...t, scale: live.current.scale, rot: live.current.rot }; }
  }
  function moved(e: React.PointerEvent) {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    const now = toPhoto(e);
    pts.current.set(e.pointerId, now);
    if (pts.current.size === 1 && typeof grab.current === 'number' && shown) pull(grab.current, now.x - prev.x, now.y - prev.y);
    else if (pts.current.size === 1 && grab.current === 'move') move(now.x - prev.x, now.y - prev.y);
    else if (pts.current.size === 2 && pinch.current) {
      const t = two(), s0 = pinch.current;
      const [lo, hi] = sizeRange(live.current.slot);
      place({ scale: r3(clamp(s0.scale * (t.d / Math.max(1, s0.d)), lo, hi)), rot: r3(clamp(s0.rot + (t.ang - s0.ang), -3.14, 3.14)) });
    }
  }
  function up(e: React.PointerEvent) {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (!pts.current.size) grab.current = null;
  }
  function key(e: React.KeyboardEvent) {
    const step = (e.shiftKey ? 10 : 2) * (view.w / 300);
    const k: Record<string, () => void> = {
      ArrowLeft: () => move(-step, 0), ArrowRight: () => move(step, 0), ArrowUp: () => move(0, -step), ArrowDown: () => move(0, step),
      '+': () => resize(1.03), '=': () => resize(1.03), '-': () => resize(1 / 1.03),
    };
    if (k[e.key]) { e.preventDefault(); k[e.key](); }
  }
  const btn = 'grid h-10 min-w-10 place-items-center rounded-full border border-a-border px-3 text-[13px] hover:border-a-accent disabled:opacity-40';
  return (
    <div className="grid content-start gap-2">
      <canvas ref={ref} tabIndex={0} onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
        onWheel={(e) => { if (img) resize(e.deltaY < 0 ? 1.04 : 1 / 1.04); }}
        className={`w-full touch-none rounded-2xl bg-a-surface outline-none focus-visible:ring-2 focus-visible:ring-a-accent ${img ? 'cursor-grab active:cursor-grabbing' : ''}`}
        data-piece={pieceAt ? JSON.stringify(pieceAt) : undefined}
        data-dots={dots ? JSON.stringify(dots.map((d) => [r3((d.x - view.x) / view.w), r3((d.y - view.y) / view.h)])) : undefined}
        aria-label="Preview on the model. Drag the piece to move it; two fingers or the mouse wheel make it bigger or smaller; arrow keys nudge it." data-testid="tryon-preview" />
      <div className="flex flex-wrap items-center justify-center gap-1.5" data-testid="tryon-handles">
        <button type="button" className={btn} disabled={!img} onClick={() => resize(1 / 1.05)} aria-label="Smaller">−</button>
        <span className="text-[12px] text-a-muted">Size</span>
        <button type="button" className={btn} disabled={!img} onClick={() => resize(1.05)} aria-label="Bigger">+</button>
        <span className="mx-1 h-6 w-px bg-a-border" />
        <button type="button" className={btn} disabled={!img} onClick={() => turn(-0.05)} aria-label="Turn left">⟲</button>
        <button type="button" className={btn} disabled={!img} onClick={() => turn(0.05)} aria-label="Turn right">⟳</button>
        <span className="mx-1 h-6 w-px bg-a-border" />
        <button type="button" className={btn} onClick={() => setClose((v) => !v)} aria-pressed={close}>{close ? 'Full photo' : 'Close up'}</button>
        {/* kept in place (only hidden) so the preview never jumps while a chain end is being pulled */}
        {bendable && (
          <span className="inline-flex rounded-full border border-a-border p-0.5" role="group" aria-label="What dragging does">
            <button type="button" aria-pressed={mode === 'move'} className={`h-9 rounded-full px-3 text-[13px] ${mode === 'move' ? 'bg-a-accent text-a-accent-ink' : ''}`} onClick={() => setMode('move')}>Move</button>
            <button type="button" aria-pressed={mode === 'shape'} className={`h-9 rounded-full px-3 text-[13px] ${mode === 'shape' ? 'bg-a-accent text-a-accent-ink' : ''}`} onClick={() => setMode('shape')}>Shape chain</button>
          </span>
        )}
        {bendable && <button type="button" className={`${btn} ${isBent(bend) ? '' : 'invisible'}`} onClick={() => onBend(NO_BEND)}>Straighten</button>}
        <button type="button" className={btn} disabled={!img || !base} onClick={() => setFinish(true)}>✨ AI finish</button>
      </div>
      {finish && <AiFinish kind={a.slot} inputs={finishInputs} token={() => api.staffToken()} onClose={() => setFinish(false)} />}
      <p className="text-center text-[11.5px] text-a-muted">{!img ? 'Upload the piece to place it on her.' : bendable && mode === 'shape' ? 'Drag any dot to shape the chain there; the other dots stay put. Tap Move to move the whole necklace.' : bendable ? 'Drag the necklace to move it; two fingers change its size and turn it. Tap Shape chain to bend it with dots.' : 'Drag the piece itself to move it. Two fingers (or the mouse wheel) change its size and turn it.'}</p>
    </div>
  );
}
