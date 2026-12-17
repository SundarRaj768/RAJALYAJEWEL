import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent as RPointerEvent, ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Camera, CameraOff, Download, ImagePlus, Minus, Plus, Redo2, RefreshCcw, RotateCcw, RotateCw, Share2, ShoppingBag, SwitchCamera, Undo2, X, Eye, EyeOff, Heart, Ear } from 'lucide-react';
import { getProduct, stockLabel } from '../data/catalog';
import { preview } from '../placement/preview';
import { useStore } from '../state/StoreContext';
import { useLook } from '../state/lookStore';
import { useSiteSettings } from '../state/siteSettings';
import { asset as assetUrl, formatPrice } from '../utils/format';
import { LIVE_SLOTS, assetsVersion, brandFrame, subscribeAssets, tryOnAssets } from './engine/assets';
import { countTryOn } from './route';
import { CAMERA_PROBLEM_TEXT, CameraController, CameraError } from './engine/camera';
import { NO_ADJUST, draw, layout, unitFor } from './engine/scene';
import type { Adjust, Frame, TryOnSlot } from './engine/scene';
import type { EarCalibration, Finger } from './engine/anchors';
import { applyEarCalibration, earOffsetFromTap, nearerEar, validEarCalibration } from './engine/anchors';
import { safeStorage } from '../utils/format';
import { PHOTO_TYPES, VideoLoop, detectPhoto, loadPhoto } from './engine/tracker';
import { AiUnavailableError, aiSupported, disposeTrackers } from './engine/vision';

export type TryOnMode = 'model' | 'photo' | 'camera';
type Picks = Record<string, Adjust>;
const SLOT_LABEL: Record<TryOnSlot, string> = { earrings: 'Earrings', necklace: 'Necklaces', ring: 'Rings', bracelet: 'Bracelets', bangles: 'Bangles' };
const TABS: TryOnSlot[] = ['earrings', 'necklace', 'ring', 'bracelet', 'bangles'];
const FINGERS: [Finger, string][] = [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['little', 'Little']];
const STEP = 0.015;
const EAR_KEY = 'ai-tryon-ears-v1';
function loadEarCal(): EarCalibration | null {
  try { return validEarCalibration(JSON.parse(safeStorage('local')?.getItem(EAR_KEY) ?? 'null')); } catch { return null; }
}

/** Virtual Try-On: brand model, your photo or the live camera. Everything stays on this device. */
export default function TryOn({ productId, mode: startMode, onClose }: { productId?: string | null; mode?: TryOnMode; onClose: () => void }) {
  const reduced = useReducedMotion();
  const { add } = useStore();
  const siteName = useSiteSettings((s) => s.name);
  const assetsV = useSyncExternalStore(subscribeAssets, assetsVersion);
  const all = useMemo(tryOnAssets, [assetsV]);
  const offered = useMemo(() => [...all.entries()]
    .filter(([id, list]) => getProduct(id) && list.some((a) => LIVE_SLOTS.includes(a.slot)))
    .map(([id, list]) => ({ product: getProduct(id)!, assets: list.filter((a) => LIVE_SLOTS.includes(a.slot)) })), [all]);
  const slots = useMemo(() => TABS.filter((s) => offered.some((o) => o.assets.some((a) => a.slot === s))), [offered]);
  const firstPick = productId && offered.some((o) => o.product.id === productId) ? productId : null;
  const [slot, setSlot] = useState<TryOnSlot>(() => (firstPick ? offered.find((o) => o.product.id === firstPick)!.assets[0].slot : 'earrings'));
  const [mode, setMode] = useState<TryOnMode>(startMode ?? 'model');
  const [history, setHistory] = useState<Picks[]>([firstPick ? { [firstPick]: NO_ADJUST } : {}]);
  const [at, setAt] = useState(0);
  const picks = history[at];
  const [active, setActive] = useState<string | null>(firstPick);
  const [showJewels, setShowJewels] = useState(true);
  const [notice, setNotice] = useState<string | null>(productId && !firstPick ? 'This piece is not ready for virtual try-on yet. You can still view and buy it as usual.' : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  // opened as a mirror (camera mode): ask for the camera straight away; it still starts only on "Start camera"
  const [askCamera, setAskCamera] = useState(startMode === 'camera');
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [saved, setSaved] = useState(false);
  const [live, setLive] = useState<{ tracked: boolean; fps: number; ms: number; hands: number }>({ tracked: false, fps: 0, ms: 0, hands: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camera = useRef(new CameraController());
  const loop = useRef<VideoLoop | null>(null);
  const images = useRef(new Map<string, HTMLImageElement>());
  const brandImg = useRef<HTMLImageElement | null>(null);
  const [, bump] = useState(0);
  // the shopper's own earlobe positions, set by tapping (kept only on this device)
  const [earCal, setEarCal] = useState<EarCalibration | null>(loadEarCal);
  const [calib, setCalib] = useState<{ got: Partial<EarCalibration> } | null>(null);

  const items = useMemo(() => Object.entries(picks).flatMap(([id, adjust]) => (offered.find((o) => o.product.id === id)?.assets ?? []).map((asset) => ({ asset, adjust }))), [picks, offered]);
  const pickedSlots = useMemo(() => [...new Set(items.map((i) => i.asset.slot))], [items]);

  // load jewellery images once
  useEffect(() => {
    for (const asset of offered.flatMap((o) => o.assets)) {
      if (images.current.has(asset.src)) continue;
      const img = new Image();
      img.src = assetUrl(asset.src);
      img.onload = () => bump((n) => n + 1);
      images.current.set(asset.src, img);
    }
  }, [offered]);

  // brand model base photo
  useEffect(() => {
    const img = new Image();
    img.src = assetUrl(preview.image);
    img.onload = () => { brandImg.current = img; bump((n) => n + 1); };
  }, []);

  const commit = useCallback((next: Picks) => {
    setHistory((h) => [...h.slice(0, at + 1), next].slice(-40));
    setAt((i) => Math.min(i + 1, 39));
  }, [at]);

  const count = (e: Parameters<typeof countTryOn>[0], id?: string | null) => countTryOn(e, mode, id);
  useEffect(() => { count('open', firstPick); /* once per opening */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggle = (id: string) => {
    if (!picks[id]) count('tried', id);
    if (picks[id]) {
      const { [id]: _, ...rest } = picks;
      commit(rest);
      if (active === id) setActive(Object.keys(rest)[0] ?? null);
    } else {
      // one piece per kind (one pair of earrings, one necklace, one ring, one bracelet); different kinds stack
      const mine = new Set(offered.find((o) => o.product.id === id)!.assets.map((a) => a.slot));
      const rest = Object.fromEntries(Object.entries(picks).filter(([k]) => !offered.find((o) => o.product.id === k)?.assets.some((a) => mine.has(a.slot))));
      commit({ ...rest, [id]: NO_ADJUST });
      setActive(id);
    }
  };
  const adjust = (fn: (a: Adjust) => Adjust) => { if (active && picks[active]) commit({ ...picks, [active]: fn(picks[active]) }); };

  // ---- drawing
  const paint = useCallback((f: Frame | null) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    let src: CanvasImageSource | null = null, w = 0, h = 0;
    if (mode === 'camera' && videoRef.current && cameraOn) { src = videoRef.current; w = videoRef.current.videoWidth; h = videoRef.current.videoHeight; }
    else if (mode === 'photo' && photo) { src = photo; w = photo.width; h = photo.height; }
    else if (mode === 'model' && brandImg.current) { src = brandImg.current; w = brandImg.current.naturalWidth; h = brandImg.current.naturalHeight; }
    if (!src || !w) { ctx.clearRect(0, 0, c.width, c.height); return; }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.drawImage(src, 0, 0, w, h);
    const raw = mode === 'model' ? brandFrame(w / preview.width, h / preview.height) : f;
    // ear fit applies to the shopper (camera and photo), never to the brand model
    const fr = raw && raw.face && mode !== 'model' && earCal ? { ...raw, face: applyEarCalibration(raw.face, earCal) } : raw;
    if (showJewels && fr) draw(ctx, layout(items, fr), images.current);
  }, [mode, cameraOn, photo, showJewels, items, earCal]);

  const frameRef = useRef<Frame | null>(null);
  useEffect(() => { if (mode !== 'camera') paint(frame); });

  // ---- camera
  const stopCamera = useCallback(() => {
    loop.current?.stop();
    loop.current = null;
    camera.current.stop(videoRef.current);
    setCameraOn(false);
  }, []);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const paintRef = useRef(paint);
  paintRef.current = paint;
  async function startCamera() {
    setAskCamera(false);
    setNotice(null);
    if (!aiSupported()) { setNotice('This browser cannot run the try-on on the device. Try the brand model or a newer browser.'); return; }
    const v = videoRef.current!;
    setBusy('Starting the camera…');
    try {
      await camera.current.start(v);
      setCameraOn(true);
      countTryOn('camera_started', 'camera');
      setBusy('Getting ready… (the first time takes a few seconds)');
      loop.current = new VideoLoop(v, () => itemsRef.current.map((i) => i.asset.slot), (f) => { frameRef.current = f; paintRef.current(f); });
      await loop.current.start();
    } catch (e) {
      stopCamera();
      setNotice(e instanceof CameraError ? CAMERA_PROBLEM_TEXT[e.problem] : e instanceof AiUnavailableError ? 'The try-on could not start on this device. You can use the brand model instead.' : 'The camera could not be started. You can try on with a photo instead.');
    } finally {
      setBusy(null);
    }
  }
  // live status for the hint and the frame-rate readout
  useEffect(() => {
    if (!cameraOn) return;
    const t = window.setInterval(() => { const st = loop.current?.stats; if (st) setLive({ tracked: st.tracked, fps: Math.round(st.fps), ms: Math.round(st.inferenceMs), hands: st.hands }); }, 500);
    return () => window.clearInterval(t);
  }, [cameraOn]);
  // leaving try-on or switching mode turns the camera off and frees the models
  useEffect(() => () => { stopCamera(); void disposeTrackers(); }, [stopCamera]);
  useEffect(() => { if (mode !== 'camera') stopCamera(); }, [mode, stopCamera]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // ---- photo
  async function onFile(file: File | undefined) {
    if (!file) return;
    setNotice(null);
    setBusy('Reading your photo on this device…');
    try {
      const c = await loadPhoto(file);
      detected.current = { photo: null, kinds: new Set() };
      setFrame(null);
      setPhoto(c);
      setMode('photo');
      countTryOn('photo_used', 'photo');
      if (!aiSupported()) setNotice('This browser cannot find the face automatically. Place the jewellery with the arrows.');
    } catch (e) {
      setNotice((e as Error).message || 'This photo could not be used.');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  // a photo is looked at again when a newly chosen kind needs another model (neck for necklaces, hands for rings)
  const detected = useRef<{ photo: HTMLCanvasElement | null; kinds: Set<string> }>({ photo: null, kinds: new Set() });
  const kindsFor = (sl: TryOnSlot[]) => new Set(['face', ...(sl.includes('necklace') || sl.includes('earrings') ? ['pose'] : []), ...(sl.some((x) => x === 'ring' || x === 'bracelet' || x === 'bangles') ? ['hands'] : [])]);
  useEffect(() => {
    if (mode !== 'photo' || !photo || !aiSupported()) return;
    const need = kindsFor(pickedSlots);
    const d = detected.current;
    if (d.photo === photo && [...need].every((k) => d.kinds.has(k))) return;
    let live = true;
    setBusy('Finding where the jewellery goes…');
    detectPhoto(photo, pickedSlots).then((f) => {
      if (!live) return;
      detected.current = { photo, kinds: need };
      setFrame(f);
      if (!f.face && !f.hands.length) countTryOn('not_found', 'photo');
      setNotice(!f.face && !f.hands.length ? 'We could not find a face clearly in this photo. Try a photo facing the camera in good light.'
        : need.has('hands') && !f.hands.length ? 'We could not find a hand in this photo. Try one with the back of your hand in view.'
        : f.face && f.face.confidence < 0.6 ? 'The face is small or partly hidden, so placement may be rough. Adjust it with the controls.' : null);
    }).catch(() => live && setNotice('This photo could not be read for try-on.')).finally(() => live && setBusy(null));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, photo, pickedSlots.join()]);

  // ---- drag and pinch to adjust the active piece
  const drag = useRef<{ id: number; x: number; y: number; base: Adjust; pinch?: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const unit = () => {
    const c = canvasRef.current!;
    const fr = mode === 'model' ? brandFrame(c.width / preview.width, c.height / preview.height) : (mode === 'camera' ? frameRef.current : frame);
    const r = c.getBoundingClientRect();
    const a = items.find((i) => i.asset.productId === active)?.asset;
    const u = (a && fr ? unitFor(a, fr, picks[active!]?.finger) : null) ?? c.height * 0.3;
    return u * Math.min(r.width / c.width, r.height / c.height);
  };
  // screen point → picture pixels (the canvas is letterboxed, and mirrored for the selfie camera)
  const toImage = (clientX: number, clientY: number) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    const k = Math.min(r.width / c.width, r.height / c.height);
    let x = (clientX - r.left - (r.width - c.width * k) / 2) / k;
    const y = (clientY - r.top - (r.height - c.height * k) / 2) / k;
    if (mirror) x = c.width - x;
    return { x, y };
  };
  function onCalibrateTap(e: RPointerEvent<HTMLCanvasElement>) {
    const f = (mode === 'camera' ? frameRef.current : frame)?.face;
    if (!f) { setNotice('Face the camera so both ears are in view, then tap.'); return; }
    const pt = toImage(e.clientX, e.clientY);
    const done = calib!.got;
    const side = done.right && !done.left ? 'left' : done.left && !done.right ? 'right' : nearerEar(f, pt);
    const o = earOffsetFromTap(f, side, pt);
    if (!o) { setNotice('Tap right on the earlobe, where an earring would hang.'); return; }
    setNotice(null);
    const got = { ...done, [side]: o };
    if (got.right && got.left) finishCalib(got);
    else setCalib({ got });
  }
  function finishCalib(got: Partial<EarCalibration>) {
    const next: EarCalibration = { right: got.right ?? earCal?.right ?? { dx: 0, dy: 0 }, left: got.left ?? earCal?.left ?? { dx: 0, dy: 0 } };
    setEarCal(next);
    try { safeStorage('local')?.setItem(EAR_KEY, JSON.stringify(next)); } catch { /* storage full or blocked: still used now */ }
    setCalib(null);
    setNotice('Earrings now follow your ears. Saved only on this device.');
    window.setTimeout(() => setNotice((n) => (n?.startsWith('Earrings now follow') ? null : n)), 3500);
  }
  function resetCalib() {
    setEarCal(null);
    safeStorage('local')?.removeItem(EAR_KEY);
    setCalib(null);
  }
  function onDown(e: RPointerEvent<HTMLCanvasElement>) {
    if (calib) { onCalibrateTap(e); return; }
    if (!active || !picks[active]) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const pts = [...pointers.current.values()];
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, base: picks[active], pinch: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : undefined };
  }
  function onMove(e: RPointerEvent<HTMLCanvasElement>) {
    if (!drag.current || !active) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const d = drag.current;
    let next: Adjust;
    if (pts.length === 2 && d.pinch) {
      next = { ...d.base, scale: Math.max(0.4, Math.min(2.5, d.base.scale * (Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / d.pinch))) };
    } else {
      const u = unit();
      const mirror = mode === 'camera' && camera.current.facing === 'user' ? -1 : 1;
      next = { ...d.base, dx: d.base.dx + ((e.clientX - d.x) / u) * mirror, dy: d.base.dy + (e.clientY - d.y) / u };
    }
    setHistory((h) => h.map((p, i) => (i === at ? { ...p, [active]: next } : p)));
  }
  function onUp(e: RPointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    if (drag.current && active) {
      const end = picks[active];
      setHistory((h) => [...h.slice(0, at).concat([{ ...h[at], [active]: drag.current!.base }]), { ...h[at], [active]: end }]);
      setAt((i) => i + 1);
    }
    drag.current = null;
  }

  // ---- capture, share, save, bag
  const selected = Object.keys(picks).map((id) => getProduct(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const total = selected.reduce((s, p) => s + p.price, 0);
  async function capture(): Promise<Blob | null> {
    const c = canvasRef.current;
    if (!c || !c.width) return null;
    const pad = Math.round(c.width * 0.04), line = Math.round(c.width * 0.032);
    const out = document.createElement('canvas');
    out.width = c.width;
    out.height = c.height + pad * 2 + line * (selected.length + 1.6);
    const x = out.getContext('2d')!;
    x.fillStyle = '#fffaf7';
    x.fillRect(0, 0, out.width, out.height);
    if (mode === 'camera' && camera.current.facing === 'user') { x.save(); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); x.restore(); } else x.drawImage(c, 0, 0);
    x.fillStyle = 'rgba(255,255,255,.75)';
    x.font = `600 ${line}px Georgia, serif`;
    x.textAlign = 'right';
    x.fillText(siteName, c.width - pad, pad + line);
    x.textAlign = 'left';
    x.fillStyle = '#3b2230';
    x.font = `500 ${Math.round(line * 0.8)}px system-ui, sans-serif`;
    selected.forEach((p, i) => x.fillText(`${p.name} · ${formatPrice(p.price)}`, pad, c.height + pad + line * (i + 1)));
    x.font = `600 ${Math.round(line * 0.85)}px system-ui, sans-serif`;
    x.fillText(`Total ${formatPrice(total)} · virtual preview`, pad, c.height + pad + line * (selected.length + 1.4));
    return new Promise((r) => out.toBlob((b) => r(b), 'image/png'));
  }
  async function download() {
    const b = await capture();
    if (!b) return;
    count('saved_picture');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `${siteName.replace(/[^A-Za-z0-9]+/g, '-')}-try-on.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function share() {
    const b = await capture();
    if (!b) return;
    const file = new File([b], 'try-on.png', { type: 'image/png' });
    count('shared');
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: siteName, text: selected.map((p) => p.name).join(', ') }); } catch { /* cancelled */ }
    } else void download();
  }
  function saveLook() {
    const store = useLook.getState();
    for (const p of selected) store.select(p);
    store.saveLook(`Try-on: ${selected.map((p) => p.name).join(', ')}`.slice(0, 60));
    setSaved(true);
    count('saved_look');
    setTimeout(() => setSaved(false), 2500);
  }
  function addAll() {
    for (const p of selected) if (p.stock !== 'out_of_stock') { add(p.id, null); count('added_to_bag', p.id); }
  }

  const activeProduct = active ? getProduct(active) : null;
  const shown = offered.filter((o) => o.assets.some((a) => a.slot === slot));
  const mirror = mode === 'camera' && camera.current.facing === 'user';
  // where the earlobes are in the photo (pixels), for checks: no identity, only two points
  const earsNow = mode === 'photo' && frame?.face ? applyEarCalibration(frame.face, earCal) : null;
  const earsAttr = earsNow ? [earsNow.right.x, earsNow.right.y, earsNow.left.x, earsNow.left.y].map(Math.round).join(',') : undefined;
  const canFitEars = pickedSlots.includes('earrings') && ((mode === 'camera' && cameraOn) || (mode === 'photo' && !!photo));
  const hasSource = (mode === 'model' && !!brandImg.current) || (mode === 'photo' && !!photo) || (mode === 'camera' && cameraOn);

  return (
    <motion.div className="fixed inset-0 z-[90] flex flex-col bg-[#14100d] text-white" role="dialog" aria-modal="true" aria-label="Virtual try-on" data-testid="try-on"
      initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
      <header className="flex items-center justify-between gap-2 px-3 py-2 sm:px-5">
        <div className="min-w-0">
          <p className="font-serif text-[20px] leading-tight sm:text-[24px]">Virtual Try-On</p>
          <p className="truncate text-[11.5px] text-white/60">A preview on this device. Sizes are approximate.</p>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-white/10 p-1" role="tablist" aria-label="Try on">
          {([['model', 'Brand model', 'Model'], ['photo', 'Your photo', 'Photo'], ['camera', 'Live camera', 'Live']] as const).map(([m, label, short]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} data-testid={`mode-${m}`}
              onClick={() => { setNotice(null); if (m === 'photo' && !photo) fileRef.current?.click(); else setMode(m); if (m === 'camera' && !cameraOn) setAskCamera(true); }}
              className={`min-h-9 rounded-full px-3 text-[12.5px] whitespace-nowrap transition ${mode === m ? 'bg-white text-[#14100d]' : 'text-white/80'}`}><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Close try-on" className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/10"><X size={20} /></button>
      </header>

      <div className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[160px_minmax(0,1fr)_300px]">
        {/* categories */}
        <nav className="absolute top-2 left-3 z-10 flex max-w-[calc(100%-1.5rem)] gap-1.5 overflow-x-auto lg:static lg:flex-col lg:p-4" aria-label="Jewellery type">
          {slots.map((s) => (
            <button key={s} type="button" aria-pressed={slot === s} onClick={() => setSlot(s)} data-testid={`slot-${s}`}
              className={`min-h-9 shrink-0 rounded-full px-3 text-left text-[12.5px] whitespace-nowrap backdrop-blur lg:min-h-11 ${slot === s ? 'bg-white text-[#14100d]' : 'bg-black/40 text-white/85 lg:bg-white/5'}`}>
              {SLOT_LABEL[s]}{pickedSlots.includes(s) && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--color-gold,#c9a45c)] align-middle" aria-label="(wearing)" />}
            </button>
          ))}
        </nav>

        {/* stage */}
        <div className="relative min-h-0 min-w-0 overflow-hidden">
          <video ref={videoRef} className="hidden" playsInline muted aria-hidden="true" />
          <canvas ref={canvasRef} data-testid="try-on-canvas" data-ears={earsAttr} data-fps={live.fps} data-ms={live.ms} data-hands={mode === "camera" ? live.hands : frame?.hands.length ?? 0} data-neck={mode === "photo" && frame?.neck ? "yes" : "no"} data-tracked={mode === 'model' ? 'brand' : (mode === 'camera' ? (cameraOn ? (live.tracked ? 'live-face' : 'live-none') : 'off') : frame?.face ? 'face' : 'none')} aria-label={selected.length ? `Preview wearing ${selected.map((p) => p.name).join(', ')}` : 'Preview'}
            className={`absolute inset-0 m-auto max-h-full max-w-full touch-none object-contain ${hasSource ? '' : 'invisible'} ${active ? 'cursor-grab' : ''}`}
            style={{ transform: mirror ? 'scaleX(-1)' : undefined, height: '100%', width: '100%' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
          {mode === 'camera' && cameraOn && (
            <p className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11.5px]" data-testid="camera-live">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" aria-hidden="true" /> Camera on · nothing is recorded
            </p>
          )}
          {mode === 'camera' && cameraOn && !busy && (pickedSlots.some((x) => x === 'earrings' || x === 'necklace') && !live.tracked ? (
            <p className="absolute inset-x-0 bottom-16 mx-auto w-fit rounded-full bg-black/60 px-3 py-1.5 text-[12.5px]" role="status">Face the camera in good light</p>
          ) : pickedSlots.some((x) => x === 'ring' || x === 'bracelet' || x === 'bangles') && !live.hands ? (
            <p className="absolute inset-x-0 bottom-16 mx-auto w-fit rounded-full bg-black/60 px-3 py-1.5 text-[12.5px]" role="status">Hold up the back of your hand, fingers apart</p>
          ) : null)}
          {mode === 'camera' && !cameraOn && !askCamera && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <div>
                <p className="text-[15px]">See the jewellery on you, live.</p>
                <button type="button" onClick={() => setAskCamera(true)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-[14px] text-[#14100d]"><Camera size={17} /> Start camera</button>
              </div>
            </div>
          )}
          {mode === 'photo' && !photo && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-[14px] text-[#14100d]"><ImagePlus size={17} /> Choose a photo</button>
            </div>
          )}
          <AnimatePresence>
            {askCamera && (
              <motion.div className="absolute inset-0 z-20 grid place-items-center bg-black/70 p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="camera-notice">
                <div className="max-w-sm rounded-[22px] bg-[#fffaf7] p-5 text-[#2b1f19]">
                  <p className="font-serif text-[22px]">Before the camera starts</p>
                  <ul className="mt-2 list-disc pl-5 text-[13.5px] leading-relaxed">
                    <li>The picture is processed only on this device, to find where the jewellery goes.</li>
                    <li>Nothing is recorded, uploaded or stored, and faces are not recognised.</li>
                    <li>The camera turns off when you stop or leave.</li>
                  </ul>
                  <div className="mt-4 flex gap-2">
                    <button type="button" onClick={startCamera} className="min-h-11 flex-1 rounded-full bg-[#2b1f19] px-4 text-[14px] text-white" data-testid="camera-allow">Start camera</button>
                    <button type="button" onClick={() => { setAskCamera(false); setMode('model'); }} className="min-h-11 rounded-full border border-black/20 px-4 text-[14px]">Not now</button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {calib && canFitEars && (
            <div className="absolute inset-x-3 bottom-16 z-10 mx-auto max-w-sm rounded-2xl bg-black/75 p-3 text-center text-[12.5px] backdrop-blur" role="status" data-testid="ear-fit">
              <p className="text-[13.5px] font-medium">Tap each earlobe once</p>
              <p className="mt-0.5 text-white/70">{calib.got.right || calib.got.left ? 'Now the other ear.' : 'Where an earring would hang. Hair behind the ears helps.'} This stays on this device.</p>
              <div className="mt-2 flex justify-center gap-2">
                {(calib.got.right || calib.got.left) && <button type="button" onClick={() => finishCalib(calib.got)} className="min-h-9 rounded-full bg-white px-4 text-[#14100d]">Done</button>}
                {earCal && <button type="button" onClick={resetCalib} className="min-h-9 rounded-full border border-white/30 px-4" data-testid="ear-fit-reset">Reset</button>}
                <button type="button" onClick={() => setCalib(null)} className="min-h-9 rounded-full border border-white/30 px-4">Cancel</button>
              </div>
            </div>
          )}
          {busy && <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-black/60 px-3 py-1.5 text-[12.5px]" role="status">{busy}</p>}
          {notice && <p className="absolute inset-x-3 top-3 mx-auto w-fit max-w-md rounded-2xl bg-black/70 px-3 py-2 text-center text-[12.5px]" role="alert" data-testid="try-on-notice">{notice}</p>}

          {/* stage tools */}
          <div className="absolute right-3 bottom-3 flex flex-col gap-1.5 lg:right-4">
            {canFitEars && <ToolBtn label="Fit earrings to my ears" pressed={!!calib} onClick={() => setCalib(calib ? null : { got: {} })}><Ear size={17} /></ToolBtn>}
            {mode === 'camera' && cameraOn && <ToolBtn label="Stop camera" onClick={stopCamera}><CameraOff size={17} /></ToolBtn>}
            {mode === 'camera' && cameraOn && <ToolBtn label="Switch camera" onClick={() => void camera.current.switchCamera(videoRef.current!).catch(() => setNotice('Could not switch the camera.'))}><SwitchCamera size={17} /></ToolBtn>}
            <ToolBtn label="Use a photo" onClick={() => fileRef.current?.click()}><ImagePlus size={17} /></ToolBtn>
            <ToolBtn label={showJewels ? 'Show without jewellery' : 'Show with jewellery'} pressed={!showJewels} onClick={() => setShowJewels((v) => !v)}>{showJewels ? <EyeOff size={17} /> : <Eye size={17} />}</ToolBtn>
          </div>
        </div>

        {/* selected pieces */}
        <aside className="hidden overflow-y-auto border-l border-white/10 p-4 lg:block" aria-label="Selected pieces">
          <SelectedPanel selected={selected} active={active} setActive={setActive} remove={toggle} total={total} addAll={addAll} />
        </aside>

        {/* bottom: adjust + carousel */}
        <div className="min-w-0 border-t border-white/10 bg-[#14100d] lg:col-span-3">
          {activeProduct && picks[activeProduct.id] && (
            <div className="flex items-center gap-1 overflow-x-auto px-3 pt-2 text-[12px] lg:justify-center" aria-label={`Adjust ${activeProduct.name}`} data-testid="adjust">
              <span className="mr-1 hidden text-white/60 sm:inline">Adjust:</span>
              <ToolBtn small label="Move up" onClick={() => adjust((a) => ({ ...a, dy: a.dy - STEP }))}>↑</ToolBtn>
              <ToolBtn small label="Move down" onClick={() => adjust((a) => ({ ...a, dy: a.dy + STEP }))}>↓</ToolBtn>
              <ToolBtn small label="Move outward" onClick={() => adjust((a) => ({ ...a, dx: a.dx - STEP }))}>←</ToolBtn>
              <ToolBtn small label="Move inward" onClick={() => adjust((a) => ({ ...a, dx: a.dx + STEP }))}>→</ToolBtn>
              <ToolBtn small label="Smaller" onClick={() => adjust((a) => ({ ...a, scale: Math.max(0.4, a.scale / 1.06) }))}><Minus size={15} /></ToolBtn>
              <ToolBtn small label="Larger" onClick={() => adjust((a) => ({ ...a, scale: Math.min(2.5, a.scale * 1.06) }))}><Plus size={15} /></ToolBtn>
              <ToolBtn small label="Rotate left" onClick={() => adjust((a) => ({ ...a, rotate: a.rotate - 0.05 }))}><RotateCcw size={15} /></ToolBtn>
              <ToolBtn small label="Rotate right" onClick={() => adjust((a) => ({ ...a, rotate: a.rotate + 0.05 }))}><RotateCw size={15} /></ToolBtn>
              {items.some((i) => i.asset.productId === activeProduct.id && i.asset.slot === 'ring') && (
                <label className="ml-1 flex items-center gap-1 whitespace-nowrap">Finger
                  <select className="min-h-9 rounded-full bg-white/10 px-2 text-[12px]" value={picks[activeProduct.id].finger ?? 'ring'} data-testid="finger"
                    onChange={(e) => adjust((a) => ({ ...a, finger: e.target.value as Finger }))}>
                    {FINGERS.map(([f, l]) => <option key={f} value={f} className="text-black">{l}</option>)}
                  </select>
                </label>
              )}
              <span className="mx-1 h-5 w-px bg-white/15" aria-hidden="true" />
              <ToolBtn small label="Undo" disabled={at === 0} onClick={() => setAt((i) => Math.max(0, i - 1))}><Undo2 size={15} /></ToolBtn>
              <ToolBtn small label="Redo" disabled={at >= history.length - 1} onClick={() => setAt((i) => Math.min(history.length - 1, i + 1))}><Redo2 size={15} /></ToolBtn>
              <ToolBtn small label="Reset placement" onClick={() => adjust(() => NO_ADJUST)}><RefreshCcw size={15} /></ToolBtn>
            </div>
          )}
          <ul className="flex snap-x gap-2 overflow-x-auto px-3 py-2" aria-label={`${SLOT_LABEL[slot]} you can try on`} data-testid="try-on-products">
            {shown.map(({ product: p }) => {
              const on = !!picks[p.id];
              return (
                <li key={p.id} className="snap-start">
                  <motion.button type="button" whileTap={reduced ? undefined : { scale: 0.95 }} aria-pressed={on} onClick={() => toggle(p.id)} data-testid={`try-${p.id}`}
                    className={`flex w-[116px] flex-col items-center gap-1 rounded-2xl border p-2 text-center text-[11.5px] transition ${on ? 'border-[var(--color-gold,#c9a45c)] bg-white/10' : 'border-white/10'}`}>
                    <img src={assetUrl(p.thumb)} alt="" className="h-14 w-14 rounded-full object-cover" loading="lazy" />
                    <span className="line-clamp-2 leading-tight">{p.name}</span>
                    <span className="text-white/60">{formatPrice(p.price)}</span>
                  </motion.button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
            <ActionBtn onClick={download} disabled={!hasSource} label="Save picture"><Download size={16} /></ActionBtn>
            <ActionBtn onClick={share} disabled={!hasSource} label="Share"><Share2 size={16} /></ActionBtn>
            <ActionBtn onClick={saveLook} disabled={!selected.length} label={saved ? 'Look saved' : 'Save look'}><Heart size={16} /></ActionBtn>
            <button type="button" onClick={addAll} disabled={!selected.length} data-testid="try-on-add"
              className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-medium text-[#14100d] disabled:opacity-40 lg:hidden">
              <ShoppingBag size={16} /> Add to bag{selected.length ? ` · ${formatPrice(total)}` : ''}
            </button>
          </div>
        </div>
      </div>
      <input ref={fileRef} type="file" accept={PHOTO_TYPES.join(',')} className="hidden" aria-label="Choose a photo" data-testid="try-on-file" onChange={(e) => void onFile(e.target.files?.[0])} />
    </motion.div>
  );
}

function SelectedPanel({ selected, active, setActive, remove, total, addAll }: {
  selected: NonNullable<ReturnType<typeof getProduct>>[]; active: string | null; setActive: (id: string) => void; remove: (id: string) => void; total: number; addAll: () => void;
}) {
  if (!selected.length) return <p className="text-[13px] text-white/60">Choose a piece below to try it on.</p>;
  return (
    <div data-testid="try-on-selected">
      <p className="text-[11.5px] tracking-[0.18em] text-white/50 uppercase">Wearing</p>
      <ul className="mt-2 grid gap-2">
        {selected.map((p) => (
          <li key={p.id} className={`flex items-center gap-2 rounded-2xl border p-2 ${active === p.id ? 'border-white/40' : 'border-white/10'}`}>
            <button type="button" onClick={() => setActive(p.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <img src={assetUrl(p.thumb)} alt="" className="h-11 w-11 rounded-xl object-cover" />
              <span className="min-w-0 text-[12.5px]"><span className="block truncate">{p.name}</span><span className="text-white/60">{formatPrice(p.price)} · {stockLabel[p.stock]}</span></span>
            </button>
            <button type="button" onClick={() => remove(p.id)} aria-label={`Remove ${p.name}`} className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10"><X size={15} /></button>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between text-[13.5px]"><span className="text-white/60">Total</span><span>{formatPrice(total)}</span></p>
      <button type="button" onClick={addAll} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-medium text-[#14100d]">
        <ShoppingBag size={16} /> Add {selected.length > 1 ? 'all ' : ''}to bag
      </button>
      <p className="mt-2 text-[11px] text-white/50">Prices and stock are checked again at checkout.</p>
    </div>
  );
}

function ToolBtn({ label, onClick, children, pressed, disabled, small }: { label: string; onClick: () => void; children: ReactNode; pressed?: boolean; disabled?: boolean; small?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
      className={`grid place-items-center rounded-full bg-black/45 text-white backdrop-blur hover:bg-black/65 disabled:opacity-35 ${small ? 'h-9 w-9 bg-white/10' : 'h-11 w-11'}`}>{children}</button>
  );
}
function ActionBtn({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/20 px-3.5 text-[12.5px] disabled:opacity-40">{children}{label}</button>
  );
}
