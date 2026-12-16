import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as RKeyboardEvent, PointerEvent as RPointerEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, FlipHorizontal, Lock, Unlock } from 'lucide-react';
import type { Placement, PlacementInput, PlacementSlot } from '../../api';
import { asset } from '../../utils/format';
import { href, useApi, useSession } from '../session';
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Select, Skeleton, useConfirm, useLoad, useToast } from '../ui';
import { MediaPicker } from './Media';

const SLOTS: [PlacementSlot, string][] = [['necklace', 'Necklace'], ['earrings', 'Earrings'], ['bracelet', 'Bracelet'], ['bangleLeft', 'Bangles (left)'], ['bangleRight', 'Bangles (right)'], ['ring', 'Ring'], ['tikka', 'Maang tikka']];
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

type Draft = PlacementInput & { id?: string; status?: Placement['status']; version?: number };

/** Pick a pose when none is in the URL. */
function PosePicker() {
  const api = useApi();
  const models = useLoad(() => api.listModels(), []);
  const poses = (models.data ?? []).flatMap((m) => m.poses.filter((p) => p.kind === 'clean').map((p) => ({ ...p, model: m.name })));
  return (
    <>
      <PageHeader title="Placement Studio" sub="Place real jewellery cut-outs on a clean model photo, save as draft, then publish to the website's preview model." />
      {models.loading ? <Skeleton className="h-48" /> : !poses.length ? <Empty title="No clean model photos yet">Add one under Brand models first.</Empty> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {poses.map((p) => (
            <li key={p.id}>
              <a href={href('studio', p.id)} className="a-card block overflow-hidden hover:border-a-accent">
                {p.image_url && <img src={asset(p.thumb_url ?? p.image_url)} alt="" className="aspect-[4/5] w-full object-cover" />}
                <span className="block p-3 text-[13px]">{p.model} · {p.label}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function PlacementStudio({ id }: { id?: string }) {
  if (!id) return <PosePicker />;
  return <Studio poseId={id} />;
}

function Studio({ poseId }: { poseId: string }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const editable = can('catalogue.write');
  const models = useLoad(() => api.listModels(), []);
  const products = useLoad(() => api.listProducts({ status: 'all', pageSize: 1000, sort: 'name', dir: 'asc' }), []);
  const placements = useLoad(() => api.listPlacements(poseId), [poseId]);
  const pose = models.data?.flatMap((m) => m.poses.map((p) => ({ ...p, model: m }))).find((p) => p.id === poseId);

  const [d, setD] = useState<Draft | null>(null);
  const [lockRatio, setLockRatio] = useState(true);
  const [showOthers, setShowOthers] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [imgRatio, setImgRatio] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'move' | 'resize'; x: number; y: number; start: Draft } | null>(null);

  const names = useMemo(() => new Map(products.data?.rows.map((p) => [p.id, p.name]) ?? []), [products.data]);
  const poseAspect = pose ? pose.width / pose.height : 0.8;

  // keep the cut-out's own proportions when resizing
  useEffect(() => {
    if (!d?.src) return;
    const im = new Image();
    im.onload = () => setImgRatio(im.naturalHeight / Math.max(1, im.naturalWidth));
    im.src = asset(d.src);
  }, [d?.src]);

  function newDraft(): Draft {
    return { pose_id: poseId, product_id: products.data?.rows[0]?.id ?? '', slot: 'necklace', side: null, src: '', x: 0.32, y: 0.42, w: 0.3, h: 0.2, rotation: 0, opacity: 1, z: 20, flip_x: false };
  }
  const set = (p: Partial<Draft>) => setD((x) => (x ? { ...x, ...p } : x));

  function onDown(e: RPointerEvent, mode: 'move' | 'resize') {
    if (!d || !editable) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, start: d };
  }
  function onMove(e: RPointerEvent) {
    const g = drag.current;
    const box = canvas.current?.getBoundingClientRect();
    if (!g || !box) return;
    const dx = (e.clientX - g.x) / box.width;
    const dy = (e.clientY - g.y) / box.height;
    if (g.mode === 'move') set({ x: r4(clamp(g.start.x + dx, -0.5, 1.2)), y: r4(clamp(g.start.y + dy, -0.5, 1.2)) });
    else {
      const w = clamp(g.start.w + dx, 0.01, 1.5);
      set({ w: r4(w), h: r4(lockRatio ? (w * imgRatio * poseAspect) : clamp(g.start.h + dy, 0.01, 1.5)) });
    }
  }
  const onUp = () => (drag.current = null);

  function nudge(e: RKeyboardEvent) {
    if (!d || !editable) return;
    const step = e.shiftKey ? 0.01 : 0.002;
    const m: Record<string, Partial<Draft>> = { ArrowLeft: { x: r4(d.x - step) }, ArrowRight: { x: r4(d.x + step) }, ArrowUp: { y: r4(d.y - step) }, ArrowDown: { y: r4(d.y + step) } };
    if (m[e.key]) {
      e.preventDefault();
      set(m[e.key]);
    }
  }

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast('ok', ok);
      placements.reload();
      return true;
    } catch (e) {
      toast('error', (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function saveDraft(publish = false) {
    if (!d) return;
    if (!d.product_id) return toast('error', 'Choose a product');
    if (publish && !d.src) return toast('error', 'Choose a jewellery cut-out before publishing');
    const { id, status: _s, version: _v, ...input } = d;
    void _s; void _v;
    setBusy(true);
    try {
      const newId = await api.savePlacement(input, id);
      if (publish) await api.publishPlacement(newId);
      toast('ok', publish ? 'Published: the website shows it on the next visit' : 'Draft saved. The website is unchanged until you publish.');
      placements.reload();
      setD(null);
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (models.error) return <ErrorNote message={models.error} onRetry={models.reload} />;
  if (!pose) return models.loading ? <Skeleton className="h-96" /> : <Empty title="Pose not found" />;
  if (pose.kind !== 'clean') return <Empty title="This photo already shows jewellery">Placements are only made on clean model photos, so the website never stacks new pieces over jewellery she is already wearing.</Empty>;

  const others = (placements.data ?? []).filter((p) => p.id !== d?.id && (showOthers ? p.status === 'published' : false));
  const list = [...(placements.data ?? [])].sort((a, b) => (names.get(a.product_id) ?? '').localeCompare(names.get(b.product_id) ?? ''));

  return (
    <>
      <a href={href('models')} className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-a-muted hover:text-a-accent"><ArrowLeft size={15} /> Brand models</a>
      <PageHeader
        title="Placement Studio"
        sub={`${pose.model.name} · ${pose.label}. Drag to move, drag the corner to resize, arrow keys to nudge. Drafts stay private until published.`}
        actions={
          <>
            <Badge tone={pose.status === 'published' && pose.model.usage_permission_confirmed ? 'ok' : 'warn'}>{pose.status === 'published' && pose.model.usage_permission_confirmed ? 'Pose live on website' : 'Pose not live yet'}</Badge>
            {editable && <Button tone="primary" onClick={() => setD(newDraft())}>New placement</Button>}
          </>
        }
      />
      <p className="mb-4 rounded-2xl bg-a-accent-soft px-4 py-3 text-[12.5px]">This is a styling preview made from real product cut-outs on a model photo. It is not a photograph of the model wearing the piece and not a personal try-on.</p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="a-card overflow-hidden p-3">
          <div
            ref={canvas}
            className="relative mx-auto w-full max-w-[560px] touch-none select-none overflow-hidden rounded-xl bg-a-raised"
            style={{ aspectRatio: `${pose.width} / ${pose.height}` }}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            data-testid="studio-canvas"
          >
            {pose.image_url && <img src={asset(pose.image_url)} alt={pose.label} className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
            {others.map((p) => (
              <img key={p.id} src={asset(p.src)} alt="" draggable={false} className="pointer-events-none absolute opacity-60"
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%`, zIndex: p.z, transform: `rotate(${p.rotation}deg) scaleX(${p.flip_x ? -1 : 1})` }} />
            ))}
            {d && (
              <div
                role="slider"
                tabIndex={0}
                aria-label="Selected piece position"
                aria-valuetext={`x ${Math.round(d.x * 100)}%, y ${Math.round(d.y * 100)}%`}
                onKeyDown={nudge}
                onPointerDown={(e) => onDown(e, 'move')}
                className="absolute cursor-move outline-2 outline-offset-0 outline-a-accent outline-dashed"
                style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.w * 100}%`, height: `${d.h * 100}%`, zIndex: 90 }}
                data-testid="studio-selected"
              >
                {d.src ? (
                  <img src={asset(d.src)} alt="" draggable={false} className="pointer-events-none h-full w-full" style={{ opacity: d.opacity, transform: `rotate(${d.rotation}deg) scaleX(${d.flip_x ? -1 : 1})` }} />
                ) : (
                  <span className="grid h-full w-full place-items-center bg-white/50 text-center text-[11px] text-a-text">Choose a cut-out</span>
                )}
                {editable && <span onPointerDown={(e) => onDown(e, 'resize')} className="absolute -right-2 -bottom-2 h-5 w-5 cursor-nwse-resize rounded-full border-2 border-white bg-a-accent shadow" aria-hidden="true" />}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {d ? (
            <Card title={d.id ? 'Edit placement' : 'New placement'}>
              <fieldset disabled={!editable || busy} className="grid gap-3">
                <Select label="Product" value={d.product_id} onChange={(e) => set({ product_id: e.target.value })}>
                  {products.data?.rows.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <Select label="Worn as" value={d.slot} onChange={(e) => set({ slot: e.target.value as PlacementSlot })}>
                    {SLOTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                  <Select label="Side" value={d.side ?? ''} onChange={(e) => set({ side: (e.target.value || null) as Draft['side'] })}>
                    <option value="">Both / centre</option><option value="left">Left</option><option value="right">Right</option>
                  </Select>
                </div>
                <Button onClick={() => setPicker(true)}>{d.src ? 'Change cut-out' : 'Choose jewellery cut-out'}</Button>
                {(['x', 'y', 'w', 'h'] as const).map((k) => (
                  <label key={k} className="grid grid-cols-[86px_1fr_62px] items-center gap-2 text-[12.5px]">
                    <span className="text-a-muted">{{ x: 'Left', y: 'Top', w: 'Width', h: 'Height' }[k]}</span>
                    <input type="range" min={k === 'w' || k === 'h' ? 0.01 : -0.2} max={k === 'w' || k === 'h' ? 1 : 1.1} step={0.001} value={d[k]}
                      onChange={(e) => { const v = Number(e.target.value); set(k === 'w' && lockRatio ? { w: v, h: r4(v * imgRatio * poseAspect) } : { [k]: v }); }} />
                    <span className="text-right tabular-nums">{(d[k] * 100).toFixed(1)}%</span>
                  </label>
                ))}
                <label className="grid grid-cols-[86px_1fr_62px] items-center gap-2 text-[12.5px]">
                  <span className="text-a-muted">Rotate</span>
                  <input type="range" min={-45} max={45} step={0.5} value={d.rotation} onChange={(e) => set({ rotation: Number(e.target.value) })} />
                  <span className="text-right tabular-nums">{d.rotation}°</span>
                </label>
                <label className="grid grid-cols-[86px_1fr_62px] items-center gap-2 text-[12.5px]">
                  <span className="text-a-muted">Opacity</span>
                  <input type="range" min={0.3} max={1} step={0.01} value={d.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} />
                  <span className="text-right tabular-nums">{Math.round(d.opacity * 100)}%</span>
                </label>
                <label className="grid grid-cols-[86px_1fr_62px] items-center gap-2 text-[12.5px]">
                  <span className="text-a-muted">Layer</span>
                  <input type="range" min={1} max={60} step={1} value={d.z} onChange={(e) => set({ z: Number(e.target.value) })} />
                  <span className="text-right tabular-nums">{d.z}</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button icon={<FlipHorizontal size={15} />} onClick={() => set({ flip_x: !d.flip_x })}>{d.flip_x ? 'Unflip' : 'Flip'}</Button>
                  <Button icon={lockRatio ? <Lock size={15} /> : <Unlock size={15} />} onClick={() => setLockRatio(!lockRatio)}>{lockRatio ? 'Keep proportions' : 'Free resize'}</Button>
                </div>
              </fieldset>
              <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-a-border pt-3">
                <Button onClick={() => setD(null)}>Cancel</Button>
                {editable && <Button busy={busy} onClick={() => saveDraft(false)}>Save draft</Button>}
                {editable && <Button tone="primary" busy={busy} onClick={() => saveDraft(true)}>Publish</Button>}
              </div>
            </Card>
          ) : (
            <Card title="Placements">
              <div className="mb-3 flex justify-between text-[12.5px]">
                <span className="text-a-muted">{list.length} on this pose</span>
                <button type="button" className="inline-flex items-center gap-1 text-a-accent" onClick={() => setShowOthers(!showOthers)}>{showOthers ? <EyeOff size={14} /> : <Eye size={14} />} {showOthers ? 'Hide' : 'Show'} other live pieces</button>
              </div>
              {placements.loading && !placements.data ? <Skeleton className="h-40" /> : !list.length ? <Empty title="Nothing placed yet" /> : (
                <ul className="max-h-[520px] divide-y divide-a-border overflow-y-auto">
                  {list.map((p) => (
                    <li key={p.id} className="py-2.5" data-testid="placement-row">
                      <div className="flex items-center gap-3">
                        <img src={asset(p.src)} alt="" className="h-11 w-11 shrink-0 rounded-lg bg-[repeating-conic-gradient(#f3e7ec_0_25%,#fff_0_50%)] bg-[length:10px_10px] object-contain" />
                        <span className="min-w-0 flex-1 text-[12.5px]">
                          <span className="block truncate font-medium">{names.get(p.product_id) ?? 'Product'}</span>
                          <span className="text-a-muted">{SLOTS.find((s) => s[0] === p.slot)?.[1]}{p.side ? ` · ${p.side}` : ''} · v{p.version}</span>
                        </span>
                        <Badge tone={p.status === 'published' ? 'ok' : 'neutral'}>{p.status}</Badge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap justify-end gap-1">
                        {editable && <Button tone="ghost" onClick={() => setD({ ...p })}>Edit</Button>}
                        {editable && p.status === 'draft' && <Button tone="ghost" busy={busy} onClick={() => act(() => api.publishPlacement(p.id), 'Published')}>Publish</Button>}
                        {editable && p.status === 'published' && <Button tone="ghost" busy={busy} onClick={() => act(() => api.unpublishPlacement(p.id), 'Taken off the website')}>Unpublish</Button>}
                        {can('catalogue.delete') && p.status === 'draft' && (
                          <Button tone="ghost" onClick={async () => { if (await confirm({ title: 'Delete this draft?', body: 'The draft placement is removed.', confirm: 'Delete', danger: true })) void act(() => api.deletePlacement(p.id), 'Draft deleted'); }}>Delete</Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
      <MediaPicker open={picker} kind="jewellery" onClose={() => setPicker(false)} onPick={(m) => set({ src: m.url })} />
    </>
  );
}
