import { AnimatePresence, motion } from 'framer-motion';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Camera, Check, Footprints, RotateCcw, ShoppingBag, X } from 'lucide-react';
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
import { ModelStage } from '../studio/ModelStage';
import { MirrorButton } from './MirrorButton';
import { useTryOnAssetsVersion } from './wear';
import { canTryOn } from '../tryon/route';
import { asset, formatPrice } from '../utils/format';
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
  if (category === 'necklaces') return 'necklaces';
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
  const { setWearId, openDetail } = useShowroom();
  const { addLook } = useStore();

  const worn = useMemo(() => [...new Set(Object.values(look).filter((id): id is string => !!id && !!getProduct(id)))], [look]);
  const [current, setCurrent] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ look: string; productId: string } | null>(null);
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

  const tap = (p: Product, e: MouseEvent<HTMLButtonElement>) => {
    setCurrent(p.id);
    if (canTryOn(p.id)) setWearId(p.id);
    if (worn.includes(p.id) && !photo) { removeProduct(p.id); return; }
    if (wearable(p.id)) {
      setPhoto(null);
      const ops = opsFor(p.id);
      select(p);
      const frame = frameRef.current?.getBoundingClientRect();
      const img = e.currentTarget.querySelector('img')?.getBoundingClientRect();
      if (!reduced && frame && img) {
        const c = centreOf(ops);
        setFlight({
          key: Date.now(), productId: p.id, src: ops[0].src, from: img,
          to: { x: frame.left + c.x * frame.width, y: frame.top + c.y * frame.height, size: Math.max(30, c.w * frame.width) },
        });
      }
      return;
    }
    // no try-on image yet: show the real photo of her wearing it, else its details
    if (p.overlay && p.look) setPhoto({ look: p.look, productId: p.id });
    else openDetail(p.id);
  };
  const piece = current ? getProduct(current) : undefined;
  const tile = (p: Product, size: 'sm' | 'md') => <PieceTile key={p.id} p={p} on={worn.includes(p.id)} size={size} onTap={tap} />;

  return (
    <section id="showroom" aria-label="Virtual showroom" data-testid="dress-stage" className="relative flex h-[100svh] min-h-[620px] flex-col overflow-hidden bg-night pt-16 md:pt-20">
      {/* the room: wall, arches and floor */}
      <img src={asset('images/showroom/wall.webp')} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" />
      <img src={asset('images/showroom/floor.webp')} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(255,236,200,0.25),transparent_60%)]" />

      <h1 className="sr-only">Step inside {site.name}</h1>

      <motion.div className="relative z-10 grid min-h-0 flex-1 grid-cols-[72px_minmax(0,1fr)_72px] gap-2 px-2 pt-2 md:grid-cols-[minmax(170px,240px)_minmax(0,auto)_minmax(170px,240px)] md:justify-center md:gap-8 md:px-[4vw] md:pt-16"
        initial={{ opacity: 0 }} animate={revealed ? { opacity: 1, transition: { duration: reduced ? 0 : 0.9 } } : {}}>
        <Vitrine testId="vitrine-rings" title={label(['rings'])} side="left">{at('rings').map((p) => tile(p, 'sm'))}</Vitrine>

        {/* centre: she stands in the arch */}
        <div ref={cellRef} className="relative flex min-h-0 min-w-0 items-end justify-center md:w-[min(42vw,calc((100svh-330px)*0.64))]">
          {aw > 0 && (
            <div ref={archRef} className="relative overflow-hidden rounded-t-full border-[3px] border-b-0 border-[#c9a45c] bg-[#1d3b33] shadow-[0_0_0_6px_rgba(255,248,235,0.7),0_20px_50px_rgba(60,40,20,0.35)]" style={{ width: aw, height: ah }}>
              <motion.div ref={frameRef} data-testid="dress-frame" className="absolute top-0" style={{ left, width: fw, height: fh }}
                initial={{ opacity: 0, scale: 1.04 }} animate={revealed ? { opacity: 1, scale: 1, transition: { duration: reduced ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] } } : {}}>
                <img src={asset(preview.medium || preview.image)} alt={worn.length ? 'The model wearing the pieces you chose (a styling preview)' : 'The model, ready to wear the pieces you choose'} className="absolute inset-0 h-full w-full select-none" draggable={false} />
                <AnimatePresence>
                  {worn.map((id) => <WornPiece key={id} productId={id} delay={flight?.productId === id ? FLY - 0.1 : 0} animate={!reduced} />)}
                </AnimatePresence>
              </motion.div>

              {/* a piece with no try-on image yet: the real photo of her wearing it */}
              <AnimatePresence>
                {photo && (
                  <motion.div key={photo.look} className="absolute inset-0 z-10 bg-night" data-testid="dress-photo" data-look={photo.look}
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.5 }}>
                    <ModelStage photo={photo.look} focus={photo.productId} reducedMotion={reduced} fit="cover" size="md" headroom className="h-full w-full" />
                    <button type="button" onClick={() => setPhoto(null)} data-testid="dress-photo-back" aria-label="Back to dressing her"
                      className="absolute bottom-2 left-1/2 inline-flex min-h-9 -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-gold/60 bg-night/85 px-3 text-[11px] text-on-night">
                      <Camera size={13} aria-hidden="true" /> Real photo <X size={13} aria-hidden="true" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
              {landed && !reduced && <Sparkle key={landed.key} x={landed.x} y={landed.y} />}
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,236,200,0.16),transparent_60%)]" />
            </div>
          )}
        </div>

        <Vitrine testId="vitrine-necklaces" title={label(['necklaces'])} side="right">{at('necklaces').map((p) => tile(p, 'sm'))}</Vitrine>
      </motion.div>

      {/* counters below: earrings and sets on the left, bangles, bracelets and the rest on the right */}
      <div className="relative z-10 grid grid-cols-2 gap-2 px-2 pt-2 md:gap-8 md:px-[4vw]">
        <Counter testId="counter-left" title={label(['earrings', 'bridal'])}>{at('counterLeft').map((p) => tile(p, 'md'))}</Counter>
        <Counter testId="counter-right" title={label([...new Set(at('counterRight').map((p) => p.category))])}>{at('counterRight').map((p) => tile(p, 'md'))}</Counter>
      </div>

      {/* what she is wearing, and what to do with it */}
      <div className="relative z-10 flex min-h-12 items-center gap-2 bg-night/90 px-3 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 md:px-[4vw]">
        {piece ? (
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-on-night" data-testid="dress-current">
            <span className="font-medium">{piece.name}</span> <span className="text-gold-light">· {formatPrice(piece.price)}</span>
            <button type="button" onClick={() => openDetail(piece.id)} className="ml-2 text-[12px] text-gold-light underline underline-offset-2">Details</button>
          </p>
        ) : <p className="min-w-0 flex-1 truncate text-[12px] text-on-night/70" data-testid="dress-hint"><span className="hidden font-serif text-[15px] text-on-night md:inline">Step inside {site.name} · </span>Tap any piece and she wears it · a styling preview</p>}
        {worn.length > 0 && (
          <>
            <button type="button" data-testid="dress-add-look" onClick={() => addLook('Showroom look', worn)} aria-label="Add the look to the bag"
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-gold px-3 text-[12px] font-medium text-night">
              <ShoppingBag size={14} aria-hidden="true" /> <span className="hidden sm:inline">Add look</span>
            </button>
            <button type="button" data-testid="dress-clear" onClick={() => { resetLook(); setPhoto(null); }} aria-label="Take everything off"
              className="grid h-9 w-9 place-items-center rounded-full border border-on-night/30 text-on-night">
              <RotateCcw size={14} aria-hidden="true" />
            </button>
          </>
        )}
        <MirrorButton iconOnly />
        <button type="button" onClick={onWalk} data-testid="view-room" aria-label="Walk the showroom" title="Walk the showroom"
          className="grid h-9 w-9 place-items-center rounded-full border border-on-night/30 text-on-night hover:border-gold">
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

/** A round piece on a shelf. */
function PieceTile({ p, on, size, onTap }: { p: Product; on: boolean; size: 'sm' | 'md'; onTap: (p: Product, e: MouseEvent<HTMLButtonElement>) => void }) {
  const canWear = wearable(p.id);
  const d = size === 'sm' ? 'h-[54px] w-[54px] md:h-[64px] md:w-[64px]' : 'h-[50px] w-[50px] md:h-[60px] md:w-[60px]';
  return (
    <button type="button" onClick={(e) => onTap(p, e)} aria-pressed={on} data-testid={`tray-${p.id}`} data-wear={canWear ? 'on-model' : p.overlay ? 'photo' : 'details'}
      aria-label={`${p.name}${on ? ', she is wearing it' : canWear ? ', put it on her' : p.overlay ? ', see her photo wearing it' : ', see details'}`}
      title={p.name}
      className="group flex shrink-0 snap-start flex-col items-center gap-1 outline-none">
      <span className={`relative block ${d} overflow-hidden rounded-full border-2 bg-white shadow-[0_4px_10px_rgba(80,50,20,0.25)] transition-transform duration-300 group-hover:-translate-y-0.5 group-active:scale-95 ${on ? 'border-gold shadow-[0_0_16px_rgba(212,175,55,0.75)]' : 'border-white/80 group-hover:border-gold/70'}`}>
        <img src={asset(p.thumb)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
        {on && <span className="absolute right-0 top-0 grid h-4 w-4 place-items-center rounded-full bg-gold text-night"><Check size={10} aria-hidden="true" /></span>}
        {!canWear && p.overlay && <span className="absolute bottom-0 left-1/2 grid h-4 w-4 -translate-x-1/2 place-items-center rounded-full bg-night/80 text-on-night"><Camera size={9} aria-hidden="true" /></span>}
      </span>
      <span className="hidden w-[76px] truncate text-center text-[10.5px] text-ink/80 md:block">{p.name}</span>
    </button>
  );
}

/** A glass vitrine with gold shelves and a dark base, standing beside the arch. */
function Vitrine({ title, side, testId, children }: { title: string; side: 'left' | 'right'; testId: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-col" data-testid={testId} data-side={side}>
      <p className="mb-1 truncate text-center text-[10px] font-medium uppercase tracking-[0.06em] text-ink/70 md:text-[12px] md:tracking-[0.18em]">{title}</p>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-t-[14px] border-2 border-b-0 border-[#c9a45c] bg-[linear-gradient(160deg,rgba(255,250,244,0.92),rgba(246,226,222,0.85))] shadow-[inset_0_0_24px_rgba(255,255,255,0.8),0_10px_30px_rgba(60,40,20,0.25)]">
        <div className="no-scrollbar grid h-full snap-y snap-proximity auto-rows-max grid-cols-1 justify-items-center gap-y-3 overflow-y-auto px-1 py-3 md:grid-cols-2 md:gap-x-2 md:px-3
          [background-image:repeating-linear-gradient(to_bottom,transparent_0,transparent_68px,rgba(201,164,92,0.9)_68px,rgba(201,164,92,0.9)_70px)] md:[background-image:repeating-linear-gradient(to_bottom,transparent_0,transparent_96px,rgba(201,164,92,0.9)_96px,rgba(201,164,92,0.9)_98px)] [background-attachment:local]">
          {children}
        </div>
        <span className="pointer-events-none absolute inset-y-0 left-[18%] w-[10%] bg-gradient-to-r from-transparent via-white/40 to-transparent" aria-hidden="true" />
      </div>
      <div className="h-7 rounded-b-[6px] border-2 border-t-0 border-[#c9a45c] bg-[linear-gradient(180deg,#3b2a1e,#20160f)] md:h-10" aria-hidden="true">
        <span className="mx-auto mt-2.5 block h-1.5 w-1.5 rounded-full bg-[#d8b26a] md:mt-4" />
      </div>
    </div>
  );
}

/** A low glass counter with pieces laid on top. */
function Counter({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <div data-testid={testId} className="min-w-0">
      <p className="mb-1 truncate px-1 text-[10px] font-medium uppercase tracking-[0.18em] text-ink/70 md:text-[12px]">{title}</p>
      <div className="overflow-hidden rounded-t-[10px] border-2 border-b-0 border-[#c9a45c] bg-[linear-gradient(180deg,rgba(255,250,244,0.95),rgba(242,222,218,0.9))] shadow-[0_8px_24px_rgba(60,40,20,0.2)]">
        <div className="no-scrollbar flex snap-x snap-proximity gap-2 overflow-x-auto px-2 py-2 md:gap-3 md:px-3">{children}</div>
      </div>
      <div className="h-4 rounded-b-[4px] border-2 border-t-0 border-[#c9a45c] bg-[linear-gradient(180deg,#3b2a1e,#20160f)] md:h-6" aria-hidden="true" />
    </div>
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
