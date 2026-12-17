import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { Check, Footprints, RotateCcw, ShoppingBag } from 'lucide-react';
import { categories, getProduct, products } from '../data/catalog';
import { useCatalogueVersion } from '../data/useCatalogue';
import { usePlacements } from '../placement';
import { preview, previewPhoto } from '../placement/preview';
import { brandFrame, brandFrameForEditing, tryOnAssets } from '../tryon/engine/assets';
import { NO_ADJUST, layout } from '../tryon/engine/scene';
import type { DrawOp } from '../tryon/engine/scene';
import { useLook } from '../state/lookStore';
import { useShowroom } from '../state/ShowroomContext';
import { useStore } from '../state/StoreContext';
import { useSiteSettings } from '../state/siteSettings';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { MirrorButton } from './MirrorButton';
import { ARCH_CLASS, BAR_CLASS, Backdrop, Rail, Shelf, TileFrame, photoRing } from './dressStyles';
import { useTryOnAssetsVersion } from './wear';
import { canTryOn } from '../tryon/route';
import { asset, formatPrice, safeStorage } from '../utils/format';

const DRESSED_KEY = 'ai-showroom-dressed';
import type { Product } from '../types';

/** How long a tapped piece flies from the tray to her (seconds). */
const FLY = 0.7;

/** Where each piece sits on the model: her measured face, neck and hand, or the exact spot set in the Placement Studio. */
function opsFor(productId: string): DrawOp[] {
  const assets = tryOnAssets().get(productId) ?? [];
  if (!assets.length) return [];
  const frame = { ...brandFrame(1, 1), hands: brandFrameForEditing(1, 1).hands };
  return layout(assets.map((a) => ({ asset: a, adjust: NO_ADJUST })), frame).filter((o) => o.opacity > 0.02);
}
const wearable = (id: string) => tryOnAssets().has(id) && opsFor(id).length > 0;

/** Centre of a piece on the photo, as a share of the photo's width and height. */
function centreOf(ops: DrawOp[]) {
  const xs = ops.flatMap((o) => [o.x - o.w / 2, o.x + o.w / 2]);
  const ys = ops.flatMap((o) => [o.y, o.y + o.h]);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2 / preview.width,
    y: (Math.min(...ys) + Math.max(...ys)) / 2 / preview.height,
    w: (Math.max(...xs) - Math.min(...xs)) / preview.width,
  };
}

interface Flight { key: number; productId: string; src: string; from: DOMRect; to: { x: number; y: number; size: number } }

/** Where each kind of piece is displayed: rings on the left, chains on the right, the rest on the counters below. */
type Place = 'rings' | 'necklaces' | 'counterLeft' | 'counterRight';
function placeOf(category: string): Place {
  if (category === 'rings') return 'rings';
  if (category === 'necklaces' || category === 'chains' || category === 'pendants') return 'necklaces';
  if (category === 'earrings' || category === 'bridal') return 'counterLeft';
  return 'counterRight'; // bangles, bracelets and any kind the owner adds later
}

/** Width / height of the centre arch the model stands in (taller on a phone, where the column is narrow). */
const archAspect = (w: number) => (w < 320 ? 0.56 : 0.64);

/**
 * The first screen: a showroom with the model standing in the centre arch.
 * Rings are displayed in the vitrine on the left, chains on the right, the other
 * pieces on the counters below. Tapping a piece flies it onto her; tapping it
 * again takes it off. A styling preview drawn from each piece's try-on image.
 */
export function DressStage({ revealed, onWalk }: { revealed: boolean; onWalk: () => void }) {
  useCatalogueVersion();
  useTryOnAssetsVersion();
  usePlacements((s) => s.config); // the published studio model replaces the bundled one
  const site = useSiteSettings();
  const reduced = usePrefersReducedMotion();
  const { look, select, removeProduct, resetLook } = useLook();
  const { setWearId, openDetail, category, selectCategory } = useShowroom();
  const { addLook } = useStore();

  // only pieces still in the shop (the catalogue can change under a saved look)
  const worn = [...new Set(Object.values(look).filter((id): id is string => !!id && !!getProduct(id)))];
  const [current, setCurrent] = useState<string | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [landed, setLanded] = useState<{ key: number; x: number; y: number } | null>(null);

  // the arch fills the centre column; her photo fills the arch, centred on her face
  const cellRef = useRef<HTMLDivElement>(null);
  const archRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = cellRef.current;
    if (!el) return;
    const measure = () => setCell({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ratio = archAspect(cell.w);
  const aw = Math.min(cell.w, cell.h * ratio), ah = aw / ratio;
  const fh = ah, fw = (fh * preview.width) / preview.height;
  const faceX = previewPhoto.face?.x ?? 0.5;
  const left = fw > aw ? Math.min(0, Math.max(aw - fw, aw / 2 - faceX * fw)) : (aw - fw) / 2;

  const order = categories.map((c) => c.id);
  const all = [...products].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  const at = (place: Place) => all.filter((p) => placeOf(p.category) === place);
  const label = (ids: string[]) => ids.map((id) => categories.find((c) => c.id === id)?.name.replace(' Collections', '') ?? id).join(' · ');

  /** Puts a piece on her, flying it in from `from` (its picture on the display). */
  const putOn = (p: Product, from?: Element | null) => {
    const ops = opsFor(p.id);
    select(p);
    const frame = frameRef.current?.getBoundingClientRect();
    const img = from?.querySelector('img')?.getBoundingClientRect();
    if (!reduced && frame && img && ops.length) {
      const c = centreOf(ops);
      setFlight({
        key: Date.now(), productId: p.id, src: ops[0].src, from: img,
        to: { x: frame.left + c.x * frame.width, y: frame.top + c.y * frame.height, size: Math.max(30, c.w * frame.width) },
      });
    }
  };

  const tap = (p: Product, e: MouseEvent<HTMLButtonElement>) => {
    setCurrent(p.id);
    if (canTryOn(p.id)) setWearId(p.id);
    if (worn.includes(p.id)) { removeProduct(p.id); return; }
    if (wearable(p.id)) { putOn(p, e.currentTarget); return; }
    // no try-on image yet: she cannot wear it here, so show its details
    openDetail(p.id);
  };

  // a collection chosen elsewhere on the page ("Seven rooms of the atelier", the bridal edit):
  // light up its display and put its first piece on her
  const [glow, setGlow] = useState<Place | null>(null);
  // the timers outlive the effect: clearing the chosen collection re-runs it
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => {
    if (!category) return;
    timers.current.forEach((t) => window.clearTimeout(t));
    const list = category === 'new-arrivals' ? all.filter((p) => p.newArrival) : all.filter((p) => p.category === category);
    selectCategory(null);
    if (!list.length) return;
    const place = placeOf(list[0].category);
    setGlow(place);
    const pick = list.find((p) => wearable(p.id) && !worn.includes(p.id)) ?? list.find((p) => wearable(p.id)) ?? list[0];
    const el = document.querySelector(`[data-testid="tray-${pick.id}"]`);
    // bring it into view inside its display (never scrolls the page)
    const box = el?.closest('.no-scrollbar');
    if (el && box) {
      const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
      box.scrollBy({ left: r.left - b.left - (b.width - r.width) / 2, top: r.top - b.top - (b.height - r.height) / 2, behavior: reduced ? 'auto' : 'smooth' });
    }
    setCurrent(pick.id);
    timers.current = [
      window.setTimeout(() => {
        if (wearable(pick.id) && !worn.includes(pick.id)) putOn(pick, document.querySelector(`[data-testid="tray-${pick.id}"]`));
      }, reduced ? 0 : 450),
      window.setTimeout(() => setGlow(null), 2600),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  // she opens dressed: on a visit's first look at the showroom, one piece of each kind she can wear
  // (the visitor's own look, if it still has pieces in the shop, is kept; "Clear" stays clear for the visit)
  const catalogueSize = all.length;
  useEffect(() => {
    if (worn.length || !catalogueSize) return;
    const store = safeStorage('session');
    if (store?.getItem(DRESSED_KEY)) return;
    store?.setItem(DRESSED_KEY, '1');
    const firstOf = (place: Place, cats?: string[]) => all.find((p) => placeOf(p.category) === place && (!cats || cats.includes(p.category)) && wearable(p.id));
    const picks = [firstOf('necklaces'), firstOf('counterLeft', ['earrings']), firstOf('rings'), firstOf('counterRight')].filter((p): p is Product => !!p);
    for (const p of picks) select(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogueSize]);

  const piece = current ? getProduct(current) : undefined;
  const tile = (p: Product, size: 'sm' | 'md') => <PieceTile key={p.id} p={p} on={worn.includes(p.id)} size={size} onTap={tap} />;

  return (
    <section id="showroom" aria-label="Virtual showroom" data-testid="dress-stage" data-style="cards" className="relative flex h-[100svh] min-h-[620px] flex-col overflow-hidden bg-night pt-16 md:pt-20">
      <Backdrop />

      <h1 className="sr-only">Step inside {site.name}</h1>

      <motion.div className="relative z-10 grid min-h-0 flex-1 grid-cols-[72px_minmax(0,1fr)_72px] gap-2 px-2 pt-2 md:grid-cols-[132px_minmax(0,1fr)_132px] md:gap-5 md:px-[3vw] md:pt-14 lg:grid-cols-[minmax(160px,240px)_auto_minmax(160px,240px)] lg:justify-center lg:gap-8 lg:px-[4vw] lg:pt-16"
        initial={{ opacity: 0 }} animate={revealed ? { opacity: 1, transition: { duration: reduced ? 0 : 0.9 } } : {}}>
        <Rail glow={glow === 'rings'} testId="vitrine-rings" title={label(at('rings').length ? [...new Set(at('rings').map((p) => p.category))] : ['rings'])} side="left">{at('rings').map((p) => tile(p, 'sm'))}</Rail>

        {/* centre: she stands in the arch */}
        <div ref={cellRef} className="relative flex min-h-0 min-w-0 items-end justify-center lg:w-[min(46vw,calc((100svh-330px)*0.64))]">
          {aw > 0 && (
            <div className="relative" style={{ width: aw, height: ah }}>
            <div ref={archRef} className={`relative h-full w-full overflow-hidden ${ARCH_CLASS}`}>
              <motion.div ref={frameRef} data-testid="dress-frame" className="absolute top-0 isolate z-0" style={{ left, width: fw, height: fh }}
                initial={{ opacity: 0, scale: 1.04 }} animate={revealed ? { opacity: 1, scale: 1, transition: { duration: reduced ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] } } : {}}>
                <img src={asset(preview.medium || preview.image)} alt={worn.length ? 'The model wearing the pieces you chose (a styling preview)' : 'The model, ready to wear the pieces you choose'} className="absolute inset-0 h-full w-full select-none" draggable={false} />
                <AnimatePresence>
                  {worn.map((id) => <WornPiece key={id} productId={id} delay={flight?.productId === id ? FLY - 0.1 : 0} animate={!reduced} />)}
                </AnimatePresence>
              </motion.div>

              {landed && !reduced && <Sparkle key={landed.key} x={landed.x} y={landed.y} />}
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,236,200,0.16),transparent_60%)]" />
            </div>
            </div>
          )}
        </div>

        <Rail glow={glow === 'necklaces'} testId="vitrine-necklaces" title={label(at('necklaces').length ? [...new Set(at('necklaces').map((p) => p.category))] : ['necklaces'])} side="right">{at('necklaces').map((p) => tile(p, 'sm'))}</Rail>
      </motion.div>

      {/* counters below: earrings and sets on the left, bangles, bracelets and the rest on the right */}
      <div className="relative z-10 grid grid-cols-2 gap-2 px-2 pt-2 md:gap-8 md:px-[4vw]">
        <Shelf glow={glow === 'counterLeft'} testId="counter-left" title={label(['earrings', 'bridal'])}>{at('counterLeft').map((p) => tile(p, 'md'))}</Shelf>
        <Shelf glow={glow === 'counterRight'} testId="counter-right" title={label([...new Set(at('counterRight').map((p) => p.category))])}>{at('counterRight').map((p) => tile(p, 'md'))}</Shelf>
      </div>
      {all.length === 0 && (
        <p className="relative z-10 mx-2 mt-1 rounded-2xl border border-white/80 bg-white/55 px-4 py-3 text-center text-[13px] text-ink/80 backdrop-blur-md md:mx-auto md:max-w-md" data-testid="dress-empty">
          The collection appears here as soon as pieces are added.
        </p>
      )}

      {/* what she is wearing, and what to do with it */}
      <div className={`relative z-10 flex min-h-12 items-center gap-2 px-3 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 md:px-[4vw] ${BAR_CLASS}`}>
        {piece ? (
          <p className="min-w-0 flex-1 truncate text-[12.5px]" data-testid="dress-current">
            <span className="font-medium">{piece.name}</span> <span className="text-gold-light">· {formatPrice(piece.price)}</span>
            <button type="button" onClick={() => openDetail(piece.id)} className="ml-2 text-[12px] text-gold-light underline underline-offset-2">Details</button>
          </p>
        ) : <p className="min-w-0 flex-1 truncate text-[12px] opacity-75" data-testid="dress-hint"><span className="hidden font-serif text-[15px] md:inline">Step inside {site.name} · </span>Tap any piece and she wears it · a styling preview</p>}
        {worn.length > 0 && (
          <>
            <button type="button" data-testid="dress-add-look" onClick={() => addLook('Showroom look', worn)} aria-label="Add the look to the bag"
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-gold px-3 text-[12px] font-medium text-night">
              <ShoppingBag size={14} aria-hidden="true" /> <span className="hidden sm:inline">Add look</span>
            </button>
            <button type="button" data-testid="dress-clear" onClick={() => resetLook()} aria-label="Take everything off"
              className="bar-btn grid h-9 w-9 place-items-center rounded-full border border-current/30">
              <RotateCcw size={14} aria-hidden="true" />
            </button>
          </>
        )}
        <MirrorButton iconOnly className="bar-btn" />
        <button type="button" onClick={onWalk} data-testid="view-room" aria-label="Walk the showroom" title="Walk the showroom"
          className="bar-btn grid h-9 w-9 place-items-center rounded-full border border-current/30 hover:border-gold">
          <Footprints size={15} aria-hidden="true" />
        </button>
      </div>

      {/* the piece flying from its display onto her */}
      <AnimatePresence>
        {flight && (
          <motion.img
            key={flight.key}
            src={asset(flight.src)}
            alt=""
            aria-hidden="true"
            data-testid="dress-flight"
            className="pointer-events-none fixed left-0 top-0 z-[60] object-contain drop-shadow-[0_6px_18px_rgba(255,214,140,0.55)]"
            initial={{ x: flight.from.left, y: flight.from.top, width: flight.from.width, height: flight.from.height, opacity: 1, rotate: -8 }}
            animate={{
              x: [flight.from.left, (flight.from.left + flight.to.x - flight.to.size / 2) / 2, flight.to.x - flight.to.size / 2],
              y: [flight.from.top, Math.min(flight.from.top, flight.to.y) - 70, flight.to.y - flight.to.size / 2],
              width: flight.to.size, height: flight.to.size, rotate: 0, opacity: [1, 1, 0],
              transition: { duration: FLY, ease: [0.45, 0, 0.2, 1], opacity: { duration: FLY, times: [0, 0.8, 1] } },
            }}
            exit={{ opacity: 0 }}
            onAnimationComplete={() => {
              const a = archRef.current?.getBoundingClientRect();
              if (a) setLanded({ key: flight.key, x: flight.to.x - a.left, y: flight.to.y - a.top });
              setFlight(null);
            }}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

/** A piece on display; how it is framed depends on the look. */
function PieceTile({ p, on, onTap }: { p: Product; on: boolean; size: 'sm' | 'md'; onTap: (p: Product, e: MouseEvent<HTMLButtonElement>) => void }) {
  const canWear = wearable(p.id);
  const d = 'h-[48px] w-[48px] rounded-xl md:h-[72px] md:w-[72px]';
  return (
    <button type="button" onClick={(e) => onTap(p, e)} aria-pressed={on} data-testid={`tray-${p.id}`} data-wear={canWear ? 'on-model' : 'details'}
      aria-label={`${p.name}${on ? ', she is wearing it' : canWear ? ', put it on her' : ', see details'}`}
      title={p.name} className="group block shrink-0 outline-none">
      <TileFrame name={p.name} price={formatPrice(p.price)} on={on}>
        <span className="relative block">
          <span className={`block ${d} overflow-hidden border-2 bg-white transition-transform duration-300 group-hover:-translate-y-0.5 group-active:scale-95 ${photoRing(on)}`}>
            <img src={asset(p.thumb)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
          </span>
          {/* badges sit on the rim, outside the picture */}
          {on && <span className="absolute -right-1.5 -top-1.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-gold text-night ring-2 ring-white" data-badge="on"><Check size={10} aria-hidden="true" /></span>}
        </span>
      </TileFrame>
    </button>
  );
}

/** One piece on her, drawn where her face, neck or hand is. It glows in as it lands. */
function WornPiece({ productId, delay, animate }: { productId: string; delay: number; animate: boolean }) {
  const ops = opsFor(productId);
  return (
    <motion.div className="pointer-events-none absolute inset-0" data-testid="dress-layer" data-product={productId}
      initial={animate ? { opacity: 0 } : false}
      animate={{ opacity: 1, transition: { duration: animate ? 0.45 : 0, delay: animate ? delay : 0 } }}
      exit={{ opacity: 0, transition: { duration: animate ? 0.3 : 0 } }}>
      {ops.map((o, i) => (
        <motion.img key={i} src={asset(o.src)} alt="" draggable={false} className="absolute max-w-none"
          style={{
            left: `${((o.x - o.w / 2) / preview.width) * 100}%`, top: `${(o.y / preview.height) * 100}%`,
            width: `${(o.w / preview.width) * 100}%`, height: `${(o.h / preview.height) * 100}%`,
            opacity: o.opacity, zIndex: o.z, transformOrigin: '50% 0%',
            rotate: `${o.rotation}rad`, scaleX: o.flipX ? -1 : 1,
          }}
          initial={animate ? { filter: 'brightness(1.9)', scale: 1.12 } : false}
          animate={{ filter: 'brightness(1)', scale: 1, transition: { duration: animate ? 0.7 : 0, delay: animate ? delay : 0, ease: [0.22, 1, 0.36, 1] } }}
        />
      ))}
    </motion.div>
  );
}

/** A small burst of gold where a piece lands. */
function Sparkle({ x, y }: { x: number; y: number }) {
  const dots = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
  return (
    <div className="pointer-events-none absolute z-20" style={{ left: x, top: y }} aria-hidden="true" data-testid="dress-sparkle">
      <motion.span className="absolute -left-6 -top-6 h-12 w-12 rounded-full border-2 border-gold-light/80"
        initial={{ scale: 0.2, opacity: 1 }} animate={{ scale: 2.2, opacity: 0 }} transition={{ duration: 0.7, ease: 'easeOut' }} />
      {dots.map((a, i) => (
        <motion.span key={i} className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-[#ffe7a8] shadow-[0_0_8px_2px_rgba(255,214,140,0.8)]"
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: Math.cos(a) * 46, y: Math.sin(a) * 46, opacity: 0, scale: 0.3 }}
          transition={{ duration: 0.75, ease: 'easeOut' }} />
      ))}
    </div>
  );
}
