import { useRef, useState } from 'react';
import { Copy, Download, FileUp } from 'lucide-react';
import type { AdminCategory, AdminProduct } from '../../api';
import { DESIGN_STYLES, OCCASIONS, toMinor, validateProduct } from '../../domain/rules';
import type { ProductInput, ProductStatus } from '../../domain/rules';
import { offerFile, parseCsv, toCsv } from '../image';
import { useApi, useSession } from '../session';
import { Badge, Button, Card, PageHeader, useLoad, useToast } from '../ui';

const BASE_COLS = ['sku', 'name', 'slug', 'category', 'status', 'price', 'mrp', 'gst_percent', 'material', 'plating', 'colour', 'stone_type', 'design_style',
  'occasion', 'weight_grams', 'dimensions', 'size', 'description', 'care', 'low_stock_alert', 'made_to_order', 'featured', 'new_arrival', 'bestseller', 'main_photo'];
const STOCK_COLS = ['on_hand', 'reserved', 'available'];
const rupees = (m: number | null) => (m == null ? '' : (m / 100).toFixed(2).replace(/\.00$/, ''));
const yes = (b: boolean) => (b ? 'yes' : 'no');

function exportRows(rows: AdminProduct[], cats: AdminCategory[], withCost: boolean) {
  const slug = new Map(cats.map((c) => [c.id, c.slug]));
  return rows.map((p) => ({
    sku: p.sku, name: p.name, slug: p.slug, category: slug.get(p.category_id) ?? '', status: p.status, price: rupees(p.price_minor), mrp: rupees(p.mrp_minor),
    gst_percent: p.tax_rate_bp / 100, material: p.material, plating: p.plating, colour: p.colour, stone_type: p.stone_type, design_style: p.design_style,
    occasion: p.occasion, weight_grams: p.weight_grams ?? '', dimensions: p.dimensions, size: p.size, description: p.description, care: p.care,
    low_stock_alert: p.low_stock_threshold, made_to_order: yes(p.made_to_order), featured: yes(p.is_featured), new_arrival: yes(p.is_new_arrival),
    bestseller: yes(p.is_bestseller), main_photo: p.images.find((i) => i.kind === 'main')?.url ?? '', on_hand: p.on_hand, reserved: p.reserved,
    available: p.available, ...(withCost ? { purchase_cost: rupees(p.purchase_cost_minor) } : {}),
  }));
}

interface RowResult { line: number; sku: string; action: 'create' | 'update'; error?: string; input?: ProductInput }

export default function ImportExport() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const cats = useLoad(() => api.listCategories(), []);
  const [csv, setCsv] = useState('');
  const [results, setResults] = useState<RowResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const withCost = can('cost.read');

  async function doExport() {
    setBusy(true);
    try {
      const all = await api.listProducts({ status: 'all', pageSize: 5000, sort: 'name', dir: 'asc' });
      const cols = [...BASE_COLS, ...STOCK_COLS, ...(withCost ? ['purchase_cost'] : [])];
      const text = toCsv(exportRows(all.rows, cats.data ?? [], withCost), cols);
      setCsv(text);
      const out = offerFile(`products-${new Date().toISOString().slice(0, 10)}.csv`, text);
      toast('ok', out === 'downloaded' ? `Exported ${all.rows.length} products` : 'Download is blocked here: copy the text below');
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function check(text: string) {
    const rows = parseCsv(text);
    if (rows.length < 2) return toast('error', 'The file has no product rows');
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const missing = ['sku', 'name', 'category', 'price'].filter((c) => !head.includes(c));
    if (missing.length) return toast('error', `Missing columns: ${missing.join(', ')}`);
    const existing = await api.listProducts({ status: 'all', pageSize: 5000 });
    const bySku = new Map(existing.rows.map((p) => [p.sku, p]));
    const catBySlug = new Map((cats.data ?? []).map((c) => [c.slug, c.id]));
    const seen = new Set<string>();
    const out: RowResult[] = rows.slice(1).map((r, i) => {
      const v = (k: string) => (r[head.indexOf(k)] ?? '').trim();
      const sku = v('sku').toUpperCase();
      const line = i + 2;
      const cur = bySku.get(sku);
      const fail = (error: string): RowResult => ({ line, sku, action: cur ? 'update' : 'create', error });
      if (seen.has(sku)) return fail('This SKU appears twice in the file');
      seen.add(sku);
      const category_id = catBySlug.get(v('category').toLowerCase());
      if (!category_id) return fail(`Unknown category "${v('category')}" (use the category slug, e.g. necklaces)`);
      const money = (k: string, optional: boolean) => {
        if (!v(k)) { if (optional) return null; throw new Error(`${k} is required`); }
        return toMinor(v(k));
      };
      const flag = (k: string, def: boolean) => (v(k) ? /^(yes|true|1|y)$/i.test(v(k)) : def);
      try {
        const input: ProductInput = {
          name: v('name'), sku, slug: v('slug') || cur?.slug || sku.toLowerCase(), category_id,
          description: v('description'), material: v('material'), plating: v('plating'), colour: v('colour'), stone_type: v('stone_type'),
          design_style: (DESIGN_STYLES as readonly string[]).includes(v('design_style')) ? v('design_style') : cur?.design_style ?? 'traditional',
          occasion: (OCCASIONS as readonly string[]).includes(v('occasion')) ? v('occasion') : cur?.occasion ?? 'festive',
          weight_grams: v('weight_grams') ? Number(v('weight_grams')) : null, dimensions: v('dimensions'), size: v('size'), care: v('care'),
          price_minor: money('price', false)!, mrp_minor: money('mrp', true),
          promo_price_minor: cur?.promo_price_minor ?? null, promo_starts_at: cur?.promo_starts_at ?? null, promo_ends_at: cur?.promo_ends_at ?? null,
          tax_rate_bp: v('gst_percent') ? Math.round(Number(v('gst_percent')) * 100) : cur?.tax_rate_bp ?? 300,
          purchase_cost_minor: withCost && head.includes('purchase_cost') ? money('purchase_cost', true) : cur?.purchase_cost_minor ?? null,
          low_stock_threshold: v('low_stock_alert') ? Number(v('low_stock_alert')) : cur?.low_stock_threshold ?? 2,
          made_to_order: flag('made_to_order', cur?.made_to_order ?? false), video_url: cur?.video_url ?? null,
          is_featured: flag('featured', cur?.is_featured ?? false), is_new_arrival: flag('new_arrival', cur?.is_new_arrival ?? false), is_bestseller: flag('bestseller', cur?.is_bestseller ?? false),
          status: (['draft', 'active', 'inactive', 'archived'].includes(v('status')) ? v('status') : cur?.status ?? 'draft') as ProductStatus,
          collection_ids: cur?.collection_ids ?? [],
          // the file's main photo replaces the current one; other photos are kept
          images: v('main_photo') ? [{ url: v('main_photo'), kind: 'main', alt: v('name') }, ...(cur?.images.filter((im) => im.kind !== 'main') ?? [])] : cur?.images ?? [],
        };
        if (v('main_photo') && !/^(https:\/\/[^\s<>"]+|[\w/-]+(\.[\w-]+)*\.(webp|jpe?g|png))$/i.test(v('main_photo'))) return fail('main_photo must be an https link or a site image path');
        const errs = validateProduct(input);
        if (Object.keys(errs).length) return fail(Object.values(errs)[0] as string);
        return { line, sku, action: cur ? 'update' : 'create', input };
      } catch (e) {
        return fail((e as Error).message);
      }
    });
    setResults(out);
  }

  async function apply() {
    if (!results || results.some((r) => r.error)) return;
    setBusy(true);
    try {
      const n = await api.importProducts(results.map((r) => r.input!));
      toast('ok', `Imported ${n} products`);
      setResults(null);
      setCsv('');
    } catch (e) {
      toast('error', `Nothing was imported: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const bad = results?.filter((r) => r.error) ?? [];
  return (
    <>
      <PageHeader title="Import & export" sub="Products as a CSV file for spreadsheets. Imports are checked first and then saved all together: if any row fails, nothing changes." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Export">
          <p className="text-[13px] text-a-muted">All products with prices and stock{withCost ? ', including the internal purchase cost (keep this file private)' : ''}.</p>
          <Button className="mt-3" tone="primary" busy={busy} icon={<Download size={16} />} onClick={doExport}>Export products</Button>
        </Card>
        {can('catalogue.write') && (
          <Card title="Import">
            <p className="text-[13px] text-a-muted">Required columns: sku, name, category (slug), price. Rows with an existing SKU update that product; new SKUs are created. Stock is not imported: record it in Inventory.</p>
            <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); setCsv(t); await check(t); } e.target.value = ''; }} data-testid="csv-file" />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button icon={<FileUp size={16} />} onClick={() => file.current?.click()}>Choose CSV file</Button>
              <Button disabled={!csv.trim()} onClick={() => check(csv)}>Check pasted text</Button>
            </div>
          </Card>
        )}
      </div>

      <Card title="CSV text" className="mt-4" actions={csv && <Button tone="ghost" icon={<Copy size={15} />} onClick={() => void navigator.clipboard?.writeText(csv).then(() => toast('ok', 'Copied'), () => toast('error', 'Copy is blocked here'))}>Copy</Button>}>
        <label className="sr-only" htmlFor="csv-text">CSV text</label>
        <textarea id="csv-text" className="a-input min-h-40 font-mono text-[12px]" value={csv} onChange={(e) => { setCsv(e.target.value); setResults(null); }} placeholder="Export to see the format, or paste CSV rows here to import." />
      </Card>

      {results && (
        <Card title="Check before import" className="mt-4" actions={can('catalogue.write') && <Button tone="primary" busy={busy} disabled={!!bad.length || !results.length} onClick={apply}>Import {results.length} rows</Button>}>
          <p className={`mb-3 text-[13px] ${bad.length ? 'text-a-danger' : 'text-a-ok'}`} role="status">
            {bad.length ? `${bad.length} row(s) need fixing. Nothing will be imported until every row is valid.` : `All ${results.length} rows are valid: ${results.filter((r) => r.action === 'create').length} new, ${results.filter((r) => r.action === 'update').length} updates.`}
          </p>
          <ul className="max-h-80 divide-y divide-a-border overflow-y-auto text-[12.5px]" data-testid="import-results">
            {results.map((r) => (
              <li key={r.line} className="flex items-center gap-3 py-1.5">
                <span className="w-14 text-a-muted">Row {r.line}</span>
                <span className="w-32 truncate font-medium">{r.sku || '—'}</span>
                <Badge tone={r.error ? 'danger' : r.action === 'create' ? 'accent' : 'neutral'}>{r.error ? 'error' : r.action}</Badge>
                {r.error && <span className="text-a-danger">{r.error}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
