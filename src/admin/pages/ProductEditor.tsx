import { useEffect, useMemo, useRef, useState } from 'react';
import { TRYON } from '../../config/features';
import type { FormEvent } from 'react';
import { ArrowLeft, Copy, ExternalLink, ImagePlus, Sparkles, Trash2 } from 'lucide-react';
import { ApiError } from '../../api';
import type { AdminProduct } from '../../api';
import {
  DESIGN_STYLES, OCCASIONS, discountPercent, priceFromDiscount, promoActive, slugify, toMinor, validateProduct,
} from '../../domain/rules';
import type { FieldErrors, ProductInput, ProductStatus } from '../../domain/rules';
import { asset } from '../../utils/format';
import { go, href, useApi, useSession } from '../session';
import {
  Badge, Button, Card, ErrorNote, PageHeader, STATUS_TONE, STOCK_LABEL, STOCK_TONE, Select, Skeleton, TextArea, TextInput, Toggle, rupees, useConfirm, useLoad, useToast,
} from '../ui';
import { stockStatus } from '../../domain/rules';
import { UploadButton } from './Media';
import { readPhoto } from '../readPhoto';
import { AUTO_NOTE, isOldAuto, makeTryOn, slotFor } from '../cutout';
import { prepareImage } from '../image';

type Img = ProductInput['images'][number];
/** Form state: money and numbers are kept as typed text until save. */
interface Form extends Omit<ProductInput, 'price_minor' | 'mrp_minor' | 'promo_price_minor' | 'purchase_cost_minor' | 'tax_rate_bp' | 'weight_grams' | 'low_stock_threshold'> {
  price: string; mrp: string; promo: string; cost: string; tax: string; weight: string; low: string;
}

const money = (m: number | null) => (m == null ? '' : String(m / 100));
const localDT = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const isoOrNull = (v: string) => (v ? new Date(v).toISOString() : null);

const EMPTY: Form = {
  name: '', sku: '', slug: '', category_id: '', description: '', material: '', plating: '', colour: '', stone_type: '',
  design_style: 'traditional', occasion: 'festive', dimensions: '', size: '', care: '', promo_starts_at: null, promo_ends_at: null,
  made_to_order: false, video_url: null, is_featured: false, is_new_arrival: true, is_bestseller: false, status: 'draft', collection_ids: [], images: [],
  price: '', mrp: '', promo: '', cost: '', tax: '3', weight: '', low: '2',
};
const toForm = (p: AdminProduct): Form => ({
  ...p,
  price: money(p.price_minor), mrp: money(p.mrp_minor), promo: money(p.promo_price_minor), cost: money(p.purchase_cost_minor),
  tax: String(p.tax_rate_bp / 100), weight: p.weight_grams == null ? '' : String(p.weight_grams), low: String(p.low_stock_threshold),
});

/** Converts the typed form into the API input, collecting number errors. */
function toInput(f: Form, errors: FieldErrors): ProductInput {
  const num = (v: string, key: keyof FieldErrors, optional: boolean): number | null => {
    if (!v.trim()) {
      if (!optional) errors[key] = 'Required';
      return optional ? null : 0;
    }
    try {
      return toMinor(v);
    } catch (e) {
      errors[key] = (e as Error).message;
      return 0;
    }
  };
  const { price, mrp, promo, cost, tax, weight, low, ...rest } = f;
  const taxN = Number(tax);
  const lowN = Number(low);
  const wN = weight.trim() ? Number(weight) : null;
  return {
    ...rest,
    price_minor: num(price, 'price_minor', false)!,
    mrp_minor: num(mrp, 'mrp_minor', true),
    promo_price_minor: num(promo, 'promo_price_minor', true),
    purchase_cost_minor: num(cost, 'purchase_cost_minor', true),
    tax_rate_bp: Number.isFinite(taxN) ? Math.round(taxN * 100) : -1,
    low_stock_threshold: Number.isFinite(lowN) ? lowN : -1,
    weight_grams: wN != null && Number.isFinite(wN) ? wN : wN == null ? null : -1,
    video_url: f.video_url?.trim() || null,
  };
}

export default function ProductEditor({ id }: { id: string }) {
  const isNew = id === 'new';
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const editable = can('catalogue.write');
  const cats = useLoad(() => api.listCategories(), []);
  const cols = useLoad(() => api.listCollections(), []);
  const prod = useLoad(() => (isNew ? Promise.resolve(null) : api.getProduct(id)), [id]);

  const [f, setF] = useState<Form>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [newImg, setNewImg] = useState('');
  // fields typed or chosen by hand: a photo reading never overwrites them
  const touched = useRef(new Set<string>());
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<{ ok: boolean; text: string } | null>(null);
  const tried = useRef(new Set<string>());
  const fRef = useRef(f);
  useEffect(() => { fRef.current = f; });

  /** Reads the main photo with the shop's free AI and fills the details it can see. */
  async function fillFromPhoto() {
    const main = f.images.find((i) => i.kind === 'main') ?? f.images[0];
    if (!main || !cats.data?.length) return;
    tried.current.add(main.url);
    setReading(true);
    setReadNote(null);
    try {
      const token = await api.staffToken();
      const s = await readPhoto(main.url, cats.data.map((c) => c.slug), token);
      const free = (k: string, now: string) => !touched.current.has(k) && !now.trim();
      const filled: string[] = [];
      const x = fRef.current; // the form as it is now (it may have been typed into while the photo was read)
      {
        const n = { ...x };
        const put = <K extends 'name' | 'description' | 'colour' | 'stone_type' | 'plating'>(k: K, v: string, label: string) => {
          if (v && free(k, x[k])) { n[k] = v; filled.push(label); }
        };
        put('name', s.name, 'name');
        if (n.name !== x.name && !slugTouched) n.slug = slugify(n.name);
        const cat = cats.data!.find((c) => c.slug === s.category);
        if (cat && !touched.current.has('category_id') && (isNew || !x.category_id)) { n.category_id = cat.id; filled.push('category'); }
        if (isNew && s.design_style && !touched.current.has('design_style')) { n.design_style = s.design_style; filled.push('style'); }
        if (isNew && s.occasion && !touched.current.has('occasion')) { n.occasion = s.occasion; filled.push('occasion'); }
        put('description', s.description, 'description');
        put('colour', s.colour, 'colour');
        put('stone_type', s.stone_type, 'stones');
        put('plating', s.finish, 'finish');
        if (s.alt) n.images = x.images.map((i) => (i.url === main.url && (!i.alt || i.alt === x.name) ? { ...i, alt: s.alt } : i));
        fRef.current = n;
        setF(n);
      }
      setDirty(true);
      setReadNote({ ok: true, text: filled.length
        ? `Filled from the photo: ${[...new Set(filled)].join(', ')}. Check them, then add the price, weight and material yourself.`
        : 'The photo was read, but every field it could fill already has your text.' });
    } catch (e) {
      setReadNote({ ok: false, text: (e as Error).message });
    } finally {
      setReading(false);
    }
  }
  // a new product's first main photo fills the details by itself
  const mainUrl = (f.images.find((i) => i.kind === 'main') ?? f.images[0])?.url;
  useEffect(() => {
    if (isNew && editable && mainUrl && !f.name.trim() && cats.data?.length && !tried.current.has(mainUrl)) void fillFromPhoto();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, editable, mainUrl, cats.data]);

  // the SKU a new product will get from its category, shown before saving
  const [autoSku, setAutoSku] = useState('');
  useEffect(() => {
    if (!isNew || !f.category_id) { setAutoSku(''); return; }
    let live = true;
    api.nextSku(f.category_id).then((s) => { if (live) setAutoSku(s); }).catch(() => { if (live) setAutoSku(''); });
    return () => { live = false; };
  }, [api, isNew, f.category_id]);

  useEffect(() => {
    if (prod.data) {
      setF(toForm(prod.data));
      setSlugTouched(true);
      setDirty(false);
    } else if (isNew) {
      setF(EMPTY);
      setSlugTouched(false);
    }
  }, [prod.data, isNew]);
  // default category for a new product once categories arrive, without touching what was typed
  const firstCat = cats.data?.[0]?.id;
  useEffect(() => {
    if (isNew && firstCat) setF((x) => (x.category_id ? x : { ...x, category_id: firstCat }));
  }, [isNew, firstCat]);

  // warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [dirty]);

  const upd = <K extends keyof Form>(k: K, v: Form[K]) => {
    setDirty(true);
    touched.current.add(k);
    setF((x) => {
      const n = { ...x, [k]: v };
      if (k === 'name' && !slugTouched) n.slug = slugify(String(v));
      return n;
    });
    if (errors[k as keyof FieldErrors]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const priceMinor = safeMinor(f.price);
  const mrpMinor = safeMinor(f.mrp);
  const disc = priceMinor != null && mrpMinor ? discountPercent(priceMinor, mrpMinor) : 0;
  const promoMinor = safeMinor(f.promo);
  const promoLive = promoMinor != null && promoActive({ promo_price_minor: promoMinor, promo_starts_at: f.promo_starts_at, promo_ends_at: f.promo_ends_at });
  const margin = useMemo(() => {
    const c = safeMinor(f.cost);
    return priceMinor && c != null ? Math.round(((priceMinor - c) / priceMinor) * 1000) / 10 : null;
  }, [f.cost, priceMinor]);

  async function save(e?: FormEvent, nextStatus?: ProductStatus) {
    e?.preventDefault();
    const errs: FieldErrors = {};
    const input = toInput(nextStatus ? { ...f, status: nextStatus } : f, errs);
    if (!can('cost.write')) input.purchase_cost_minor = prod.data?.purchase_cost_minor ?? null;
    Object.assign(errs, { ...validateProduct(input), ...errs });
    if (Object.keys(errs).length) {
      setErrors(errs);
      toast('error', 'Please correct the highlighted fields');
      document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    setSaving(true);
    try {
      const saved = await api.saveProduct(input, isNew ? undefined : id);
      setDirty(false);
      setErrors({});
      toast('ok', isNew ? 'Product created' : nextStatus ? `Product ${nextStatus === 'active' ? 'published' : nextStatus}` : 'Changes saved');
      await ensureTryOn(saved.id, input);
      if (isNew) go('products', saved.id);
      else prod.reload();
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields as FieldErrors);
      toast('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  /**
   * The first time a product is saved with a main photo, its try-on image is made from that photo
   * (background removed in the browser, placed on the model automatically) and published, so the
   * showroom model can wear it. An existing try-on image is never replaced.
   */
  async function ensureTryOn(productId: string, input: ProductInput) {
    const slug = cats.data?.find((c) => c.id === input.category_id)?.slug ?? '';
    const slot = slotFor(slug);
    const main = input.images.find((i) => i.kind === 'main');
    if (!TRYON || !slot || !main || !can('catalogue.write')) return;
    try {
      const have = await api.listTryOnAssets(true);
      // one the owner placed by hand is never touched; an older automatic one is made again
      const old = have.find((a) => a.product_id === productId);
      if (old && !isOldAuto(old.notes)) return;
      toast('ok', 'Making the try-on image from the photo…');
      const t = await makeTryOn(asset(main.url), slot);
      const file = await prepareImage(new File([t.png], 'try-on.png', { type: 'image/png' }), 'jewellery');
      const m = await api.uploadMedia(file.blob, { name: `${input.name} try-on`, kind: 'jewellery', alt: `${input.name} try-on cut-out`, width: file.width, height: file.height, type: file.type });
      await api.saveTryOnAsset({ product_id: productId, slot: old?.slot ?? slot, image_url: m.url, image_left_url: null, ...t.fit, status: 'published', notes: AUTO_NOTE }, old?.id);
      toast('ok', 'Try-on ready: the showroom model can wear it now');
    } catch (e) {
      toast('error', `Try-on not made: ${(e as Error).message}`);
    }
  }

  async function setStatus(s: ProductStatus) {
    if (s === 'archived' && !(await confirm({ title: 'Archive this product?', body: 'It will be removed from the website and hidden from most lists. You can restore it later by changing its status.', confirm: 'Archive', danger: true }))) return;
    await save(undefined, s);
  }

  async function duplicate() {
    try {
      const c = await api.duplicateProduct(id);
      toast('ok', `Draft copy created: ${c.sku}`);
      go('products', c.id);
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }

  function addImage() {
    const url = newImg.trim();
    if (!/^https:\/\/[^\s<>"]+$/.test(url) && !(/^[\w/-]+(\.[\w-]+)*\.(webp|jpe?g|png|avif)$/i.test(url) && !url.includes('..'))) {
      setErrors((e) => ({ ...e, images: 'Use an https:// link or a site asset path' }));
      return;
    }
    const kind: Img['kind'] = f.images.some((i) => i.kind === 'main') ? 'gallery' : 'main';
    upd('images', [...f.images, { url, kind, alt: f.name }]);
    setNewImg('');
  }

  if (prod.error) return <ErrorNote message={prod.error} onRetry={prod.reload} />;
  if (!isNew && !prod.data) return <div className="space-y-3"><Skeleton className="h-12 w-80" /><Skeleton className="h-96" /></div>;
  const p = prod.data;
  const st = p ? stockStatus(p.available, p.low_stock_threshold, p.made_to_order) : null;
  const siteId = p?.legacy_id ?? p?.slug;

  return (
    <form onSubmit={save} noValidate>
      <a href={href('products')} className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-a-muted hover:text-a-accent"><ArrowLeft size={15} /> All products</a>
      <PageHeader
        title={isNew ? 'New product' : f.name || 'Product'}
        sub={p ? `${p.sku} · updated ${new Date(p.updated_at).toLocaleString('en-IN')}` : 'Saved as a draft until you publish it.'}
        actions={
          <>
            {p && <Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge>}
            {p?.status === 'active' && siteId && <a href={`/#/product/${encodeURIComponent(siteId)}`} target="_blank" rel="noopener" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-a-border px-4 text-[13.5px] hover:border-a-accent"><ExternalLink size={15} /> View on site</a>}
            {editable && p && <Button icon={<Copy size={15} />} onClick={duplicate}>Duplicate</Button>}
          </>
        }
      />
      {!editable && <p className="mb-4 rounded-2xl bg-a-accent-soft px-4 py-3 text-[13px]">Your role can view products but not change them.</p>}

      <fieldset disabled={!editable || saving} className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card title="Details" actions={editable && (
            <Button icon={<Sparkles size={15} />} onClick={() => void fillFromPhoto()} disabled={reading || !mainUrl} data-testid="fill-from-photo"
              title={mainUrl ? 'Read the main photo and fill the details it shows' : 'Add a main photo first'}>
              {reading ? 'Reading the photo…' : 'Fill from photo'}
            </Button>
          )}>
            {isNew && !mainUrl && <p className="mb-3 rounded-2xl bg-a-accent-soft px-4 py-2.5 text-[13px]">Tip: add the main photo first (above). The name, category, description and look fill themselves from it; you add the price, weight and material.</p>}
            {readNote && <p role="status" data-testid="photo-reading" className={`mb-3 rounded-2xl px-4 py-2.5 text-[13px] ${readNote.ok ? 'bg-a-accent-soft' : 'bg-a-danger/10 text-a-danger'}`}>{readNote.text}</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2"><TextInput label="Product name" required value={f.name} error={errors.name} onChange={(e) => upd('name', e.target.value)} /></div>
              <TextInput label="SKU" value={f.sku} error={errors.sku} data-testid="sku-input"
                placeholder={autoSku ? `${autoSku} (automatic)` : 'Automatic'}
                hint={p ? 'Your own code for this piece. Not shown to customers.' : autoSku ? `Leave empty and it becomes ${autoSku}, from the category. Not shown to customers.` : 'Leave empty: made from the category when you save (e.g. NECK-001). Not shown to customers.'}
                onChange={(e) => upd('sku', e.target.value.toUpperCase())} />
              <TextInput label="URL slug" required value={f.slug} error={errors.slug} onChange={(e) => { setSlugTouched(true); upd('slug', e.target.value.toLowerCase()); }} />
              <Select label="Category" required value={f.category_id} error={errors.category_id} onChange={(e) => upd('category_id', e.target.value)}>
                <option value="">Choose…</option>
                {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.is_active ? '' : ' (hidden)'}</option>)}
              </Select>
              <Select label="Design style" value={f.design_style} error={errors.design_style} onChange={(e) => upd('design_style', e.target.value)}>
                {DESIGN_STYLES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
              </Select>
              <div className="md:col-span-2"><TextArea label="Description" value={f.description} error={errors.description} hint="Plain text. HTML and scripts are not allowed." onChange={(e) => upd('description', e.target.value)} /></div>
            </div>
          </Card>

          <Card title="Material & specifications">
            <div className="grid gap-4 md:grid-cols-2">
              <TextInput label="Material" value={f.material} error={errors.material} onChange={(e) => upd('material', e.target.value)} />
              <TextInput label="Plating / finish" value={f.plating} onChange={(e) => upd('plating', e.target.value)} />
              <TextInput label="Colour" value={f.colour} onChange={(e) => upd('colour', e.target.value)} />
              <TextInput label="Stones" value={f.stone_type} onChange={(e) => upd('stone_type', e.target.value)} />
              <Select label="Occasion" value={f.occasion} error={errors.occasion} onChange={(e) => upd('occasion', e.target.value)}>
                {OCCASIONS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
              </Select>
              <TextInput label="Weight (grams)" inputMode="decimal" value={f.weight} error={errors.weight_grams} onChange={(e) => upd('weight', e.target.value)} />
              <TextInput label="Dimensions" value={f.dimensions} error={errors.dimensions} onChange={(e) => upd('dimensions', e.target.value)} />
              <TextInput label="Size" value={f.size} onChange={(e) => upd('size', e.target.value)} />
              <div className="md:col-span-2"><TextArea label="Care instructions" value={f.care} error={errors.care} onChange={(e) => upd('care', e.target.value)} /></div>
              <div className="md:col-span-2"><TextInput label="Video link (optional)" type="url" placeholder="https://" value={f.video_url ?? ''} error={errors.video_url} onChange={(e) => upd('video_url', e.target.value)} /></div>
            </div>
          </Card>

          {/* every product starts with its photo: the details fill themselves from it */}
          <Card title="Photos" className="order-first">
            {errors.images && <p role="alert" className="mb-3 text-[13px] text-a-danger">{errors.images}</p>}
            {f.images.length === 0 ? (
              <p className="mb-3 text-[13px] text-a-muted">No photos yet. A main photo is needed before the product can go live.</p>
            ) : (
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {f.images.map((img, i) => (
                  <li key={`${img.url}-${i}`} className="overflow-hidden rounded-2xl border border-a-border">
                    <img src={asset(img.url)} alt={img.alt || ''} className="aspect-square w-full bg-a-raised object-cover" loading="lazy" />
                    <div className="flex items-center gap-1 p-2">
                      <select aria-label="Photo type" className="a-input min-h-8 px-2 py-1 text-[12px]" value={img.kind} onChange={(e) => {
                        const kind = e.target.value as Img['kind'];
                        upd('images', f.images.map((x, j) => (j === i ? { ...x, kind } : kind === 'main' && x.kind === 'main' ? { ...x, kind: 'gallery' } : x)));
                      }}>
                        <option value="main">Main</option><option value="gallery">Gallery</option><option value="detail">Detail</option><option value="thumb">Thumbnail</option><option value="cutout">Cut-out</option>
                      </select>
                      <button type="button" aria-label="Remove photo" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-a-muted hover:text-a-danger" onClick={() => upd('images', f.images.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <label className="flex-1"><span className="sr-only">Photo link</span><input className="a-input" placeholder="https://… photo link" value={newImg} onChange={(e) => setNewImg(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addImage(); } }} /></label>
              <Button icon={<ImagePlus size={15} />} onClick={addImage}>Add</Button>
            </div>
            {can('catalogue.write') && (
              <div className="mt-2">
                <UploadButton kind="product" label="Upload photos" onDone={(ms) => {
                  const x = fRef.current;
                  let hasMain = x.images.some((i) => i.kind === 'main');
                  const added = ms.map((m) => { const k = hasMain ? 'gallery' as const : 'main' as const; hasMain = true; return { url: m.url, kind: k, alt: m.alt || x.name }; });
                  upd('images', [...x.images, ...added]);
                }} />
              </div>
            )}
            <p className="mt-2 text-[12px] text-a-muted">Use only photos you own or have permission to use.</p>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Publishing">
            <Select label="Status" value={f.status} onChange={(e) => upd('status', e.target.value as ProductStatus)} hint="Only Active products appear on the website.">
              <option value="draft">Draft</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option>
            </Select>
            <div className="mt-4 space-y-3">
              <Toggle label="Featured" checked={f.is_featured} onChange={(v) => upd('is_featured', v)} />
              <Toggle label="New arrival" checked={f.is_new_arrival} onChange={(v) => upd('is_new_arrival', v)} />
              <Toggle label="Bestseller" checked={f.is_bestseller} onChange={(v) => upd('is_bestseller', v)} />
              <Toggle label="Made to order" hint="Shown as available even with no stock" checked={f.made_to_order} onChange={(v) => upd('made_to_order', v)} />
            </div>
          </Card>

          <Card title="Pricing">
            <div className="grid gap-4">
              <div className="grid grid-cols-2 gap-3">
                <TextInput label="Selling price (₹)" inputMode="decimal" required value={f.price} error={errors.price_minor} onChange={(e) => upd('price', e.target.value)} />
                <TextInput label="MRP (₹)" inputMode="decimal" value={f.mrp} error={errors.mrp_minor} onChange={(e) => upd('mrp', e.target.value)} />
              </div>
              <div className="flex items-end gap-2">
                <TextInput label="Discount %" inputMode="decimal" value={disc ? String(disc) : ''} placeholder="0" disabled={!mrpMinor} hint={mrpMinor ? 'Changing this sets the selling price from the MRP' : 'Enter an MRP to use a discount'} onChange={(e) => {
                  const pct = Number(e.target.value);
                  if (mrpMinor && Number.isFinite(pct) && pct >= 0 && pct < 100) upd('price', String(priceFromDiscount(mrpMinor, pct) / 100));
                }} />
              </div>
              <TextInput label="GST %" inputMode="decimal" value={f.tax} error={errors.tax_rate_bp} onChange={(e) => upd('tax', e.target.value)} />
              <div className="rounded-2xl border border-a-border p-3">
                <p className="mb-2 text-[12.5px] font-medium">Promotion (optional)</p>
                <div className="grid gap-3">
                  <TextInput label="Promotional price (₹)" inputMode="decimal" value={f.promo} error={errors.promo_price_minor} onChange={(e) => upd('promo', e.target.value)} />
                  <div className="grid grid-cols-2 gap-2">
                    <TextInput label="Starts" type="datetime-local" value={localDT(f.promo_starts_at)} onChange={(e) => upd('promo_starts_at', isoOrNull(e.target.value))} />
                    <TextInput label="Ends" type="datetime-local" value={localDT(f.promo_ends_at)} error={errors.promo_ends_at} onChange={(e) => upd('promo_ends_at', isoOrNull(e.target.value))} />
                  </div>
                  {promoMinor != null && <p className="text-[12px] text-a-muted">{promoLive ? 'Running now — customers see the promotional price.' : 'Not running now — customers see the selling price.'}</p>}
                </div>
              </div>
              {can('cost.read') && (
                <div className="rounded-2xl bg-a-raised p-3">
                  <TextInput label="Purchase cost (₹) — internal" inputMode="decimal" value={f.cost} error={errors.purchase_cost_minor} disabled={!can('cost.write')} onChange={(e) => upd('cost', e.target.value)} hint="Never shown on the website." />
                  {margin != null && <p className="mt-2 text-[12px] text-a-muted">Margin on selling price: {margin}%</p>}
                </div>
              )}
            </div>
          </Card>

          <Card title="Stock">
            {p && st ? (
              <>
                <p className="flex items-center gap-2 text-[13.5px]"><Badge tone={STOCK_TONE[st]}>{STOCK_LABEL[st]}</Badge> {p.available} available</p>
                <p className="mt-1 text-[12px] text-a-muted">On hand {p.on_hand} · reserved {p.reserved} · damaged {p.damaged}</p>
              </>
            ) : (
              <p className="text-[13px] text-a-muted">New products start with 0 stock. Add stock from Inventory after saving.</p>
            )}
            <div className="mt-3"><TextInput label="Low-stock alert at" inputMode="numeric" value={f.low} error={errors.low_stock_threshold} onChange={(e) => upd('low', e.target.value)} /></div>
            {p && <a href={href('inventory')} className="mt-3 inline-block text-[13px] text-a-accent">Adjust stock in Inventory</a>}
          </Card>

          <Card title="Collections">
            {cols.data?.length ? (
              <ul className="space-y-2">
                {cols.data.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-center gap-2 text-[13.5px]">
                      <input type="checkbox" checked={f.collection_ids.includes(c.id)} onChange={(e) => upd('collection_ids', e.target.checked ? [...f.collection_ids, c.id] : f.collection_ids.filter((x) => x !== c.id))} />
                      {c.name}
                    </label>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[13px] text-a-muted">No collections yet.</p>}
          </Card>

          {p && TRYON && (
            <Card title="Model preview">
              <p className="text-[13px] text-a-muted">{p.has_model_preview ? 'This piece has a placement on the brand model.' : 'No model photo yet. Add one in Placement Studio, or publish a try-on image in Try-On Assets so the showroom model can wear it.'}</p>
            </Card>
          )}
        </div>
      </fieldset>

      {editable && (
        <div className="sticky bottom-0 z-20 mt-6 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-a-border bg-a-surface/90 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
          {dirty && <span className="mr-auto text-[12.5px] text-a-muted">Unsaved changes</span>}
          {p && p.status !== 'archived' && <Button tone="danger" disabled={saving} onClick={() => setStatus('archived')}>Archive</Button>}
          {p && p.status === 'active' && <Button disabled={saving} onClick={() => setStatus('inactive')}>Unpublish</Button>}
          {p && p.status !== 'active' && <Button disabled={saving} onClick={() => setStatus('active')}>Publish</Button>}
          <Button tone="primary" type="submit" busy={saving}>{isNew ? 'Create product' : 'Save changes'}</Button>
        </div>
      )}
      {p && <p className="mt-3 text-[12px] text-a-muted">Prices shown to customers: {rupees(promoLive && promoMinor != null ? promoMinor : priceMinor)}{disc ? ` (${disc}% off MRP)` : ''}.</p>}
    </form>
  );
}

function safeMinor(v: string): number | null {
  if (!v.trim()) return null;
  try {
    return toMinor(v);
  } catch {
    return null;
  }
}
