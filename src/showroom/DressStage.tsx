import { AnimatePresence, motion } from 'framer-motion';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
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

/**
 * The first screen: the model, full size, and every piece of jewellery in a tray below.
 * Tapping a piece flies it onto her; tapping it again takes it off. A styling preview
 * drawn from each piece's try-on image, not a photograph of her wearing it.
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
  const [filter, setFilter] = useState<string>('all');

  // the photo is as tall as the stage, centred on her face (cropped at the sides on a phone)
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fh = box.h, fw = (fh * preview.width) / preview.height;
  const faceX = previewPhoto.face?.x ?? 0.5;
  const left = fw > box.w ? Math.min(0, Math.max(box.w - fw, box.w / 2 - faceX * fw)) : (box.w - fw) / 2;

  const order = categories.map((c) => c.id);
  const all = [...products].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  const list = filter === 'all' ? all : filter === 'new' ? all.filter((p) => p.newArrival) : all.filter((p) => p.category === filter);
  const chips = [
    { id: 'all', label: 'All' },
    ...categories.filter((c) => products.some((p) => p.category === c.id)).map((c) => ({ id: c.id, label: c.name.replace(' Collections', '') })),
    ...(products.some((p) => p.newArrival) ? [{ id: 'new', label: 'New' }] : []),
  ];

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
          to: { x: frame.left + c.x * frame.width, y: frame.top + c.y * frame.height, size: Math.max(36, c.w * frame.width) },
        });
      }
      return;
    }
    // no try-on image yet: show the real photo of her wearing it, else its details
    if (p.overlay && p.look) setPhoto({ look: p.look, productId: p.id });
    else openDetail(p.id);
  };
  const piece = current ? getProduct(current) : undefined;

  return (
    <section id="showroom" aria-label="Virtual showroom" data-testid="dress-stage" className="relative flex h-[100svh] min-h-[600px] flex-col overflow-hidden bg-night pt-16 md:pt-20">
      {/* the stage: her photo, the pieces she wears, and the flight in */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
        <img src={asset(preview.blur)} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(255,226,170,0.18),transparent_65%)]" />
        {box.h > 0 && (
          <motion.div
            ref={frameRef}
            data-testid="dress-frame"
            className="absolute top-0"
            style={{ left, width: fw, height: fh, WebkitMaskImage: fw < box.w ? 'linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)' : undefined, maskImage: fw < box.w ? 'linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)' : undefined }}
            initial={{ opacity: 0, scale: 1.03 }}
            animate={revealed ? { opacity: 1, scale: 1, transition: { duration: reduced ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] } } : {}}
          >
            <img src={asset(preview.medium || preview.image)} alt={worn.length ? 'The model wearing the pieces you chose (a styling preview)' : 'The model, ready to wear the pieces you choose'} className="absolute inset-0 h-full w-full select-none" draggable={false} />
            <AnimatePresence>
              {worn.map((id) => <WornPiece key={id} productId={id} delay={flight?.productId === id ? FLY - 0.1 : 0} animate={!reduced} />)}
            </AnimatePresence>
          </motion.div>
        )}

        {/* a piece with no try-on image yet: the real photo of her wearing it */}
        <AnimatePresence>
          {photo && (
            <motion.div key={photo.look} className="absolute inset-0 z-10 bg-night" data-testid="dress-photo" data-look={photo.look}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.5 }}>
              <ModelStage photo={photo.look} focus={photo.productId} reducedMotion={reduced} fit="cover" size="md" headroom className="h-full w-full" />
              <button type="button" onClick={() => setPhoto(null)} data-testid="dress-photo-back"
                className="absolute left-1/2 top-3 inline-flex min-h-10 -translate-x-1/2 items-center gap-1.5 rounded-full border border-gold/60 bg-night/85 px-4 text-[12px] text-on-night">
                <Camera size={14} aria-hidden="true" /> Real photo · back to dressing her <X size={14} aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {landed && !reduced && <Sparkle key={landed.key} x={landed.x} y={landed.y} />}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-night via-night/60 to-transparent" />
        <motion.div initial={{ opacity: 0, y: 12 }} animate={revealed ? { opacity: 1, y: 0, transition: { delay: reduced ? 0 : 0.9, duration: 0.7 } } : {}}
          className="pointer-events-none absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3 md:bottom-6 md:left-[5vw] md:right-[5vw]">
          <div className="min-w-0 max-w-[62%]">
            <p className="eyebrow">The virtual atelier</p>
            <h1 className="font-serif text-[24px] leading-[1.05] text-on-night md:text-[clamp(34px,3.4vw,50px)]">Step inside {site.name}</h1>
            <p className="mt-1 text-[12px] text-on-night/75 md:text-[14px]" data-testid="dress-hint">
              {worn.length ? 'Tap a piece again to take it off.' : 'Tap any piece below and she wears it.'} A styling preview.
            </p>
          </div>
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <span className="md:hidden"><MirrorButton short className="min-h-10 px-3 text-[12px]" /></span>
            <span className="hidden md:block"><MirrorButton className="min-h-10 px-3 text-[12px]" /></span>
            <button type="button" onClick={onWalk} data-testid="view-room"
              className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-on-night/30 bg-night/80 px-3 text-[12px] text-on-night hover:border-gold hover:text-gold-light">
              <Footprints size={14} aria-hidden="true" /> Walk the showroom
            </button>
          </div>
        </motion.div>
      </div>

      {/* the tray: every piece in the shop, newest uploads included */}
      <div className="relative z-10 border-t border-gold/20 bg-night/95 pb-[max(env(safe-area-inset-bottom),10px)] pt-2" data-testid="dress-tray">
        <div className="flex min-h-9 items-center gap-2 px-4 md:px-[5vw]">
          {piece ? (
            <p className="min-w-0 flex-1 truncate text-[13px] text-on-night" data-testid="dress-current">
              <span className="font-medium">{piece.name}</span> <span className="text-gold-light">· {formatPrice(piece.price)}</span>
              <button type="button" onClick={() => openDetail(piece.id)} className="ml-2 text-[12px] text-gold-light underline underline-offset-2">Details</button>
            </p>
          ) : <p className="flex-1 text-[12px] text-on-night/60">{list.length} pieces · scroll and tap</p>}
          {worn.length > 0 && (
            <>
              <button type="button" data-testid="dress-add-look" onClick={() => addLook('Showroom look', worn)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full bg-gold px-3 text-[12px] font-medium text-night">
                <ShoppingBag size={14} aria-hidden="true" /> Add look
              </button>
              <button type="button" data-testid="dress-clear" onClick={() => { resetLook(); setPhoto(null); }} aria-label="Take everything off"
                className="inline-flex min-h-9 items-center gap-1 rounded-full border border-on-night/30 px-3 text-[12px] text-on-night">
                <RotateCcw size={13} aria-hidden="true" /> Clear
              </button>
            </>
          )}
        </div>
        <div className="no-scrollbar mt-1 flex gap-2 overflow-x-auto px-4 md:justify-center md:px-[5vw]" role="tablist" aria-label="Kinds of jewellery">
          {chips.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={filter === c.id} onClick={() => setFilter(c.id)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[12px] ${filter === c.id ? 'border-gold bg-gold/20 text-gold-light' : 'border-on-night/20 text-on-night/80'}`}>
              {c.label}
            </button>
          ))}
        </div>
        <ul className="no-scrollbar mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-[max(1rem,calc(50%-44px))] pb-1 md:px-[max(5vw,calc(50%-44px))]" aria-label="Jewellery">
          {list.map((p) => {
            const on = worn.includes(p.id);
            const canWear = wearable(p.id);
            return (
              <li key={p.id} className="w-[84px] shrink-0 snap-center">
                <button type="button" onClick={(e) => tap(p, e)} aria-pressed={on} data-testid={`tray-${p.id}`} data-wear={canWear ? 'on-model' : p.overlay ? 'photo' : 'details'}
                  aria-label={`${p.name}${on ? ', she is wearing it' : canWear ? ', put it on her' : p.overlay ? ', see her photo wearing it' : ', see details'}`}
                  className="group flex w-full flex-col items-center gap-1 outline-none">
                  <span className={`relative block h-[72px] w-[72px] overflow-hidden rounded-full border-2 transition-transform duration-300 group-active:scale-95 ${on ? 'border-gold shadow-[0_0_18px_rgba(212,175,55,0.55)]' : 'border-on-night/15 group-hover:border-gold/60'}`}>
                    <img src={asset(p.thumb)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                    {on && <span className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-gold text-night"><Check size={12} aria-hidden="true" /></span>}
                    {!canWear && p.overlay && <span className="absolute bottom-0.5 left-1/2 grid h-5 w-5 -translate-x-1/2 place-items-center rounded-full bg-night/80 text-on-night"><Camera size={11} aria-hidden="true" /></span>}
                  </span>
                  <span className="line-clamp-2 text-center text-[10.5px] leading-tight text-on-night/80">{p.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* the piece flying from the tray onto her */}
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
              y: [flight.from.top, Math.min(flight.from.top, flight.to.y) - 80, flight.to.y - flight.to.size / 2],
              width: flight.to.size, height: flight.to.size, rotate: 0, opacity: [1, 1, 0],
              transition: { duration: FLY, ease: [0.45, 0, 0.2, 1], opacity: { duration: FLY, times: [0, 0.8, 1] } },
            }}
            exit={{ opacity: 0 }}
            onAnimationComplete={() => {
              const s = stageRef.current?.getBoundingClientRect();
              if (s) setLanded({ key: flight.key, x: flight.to.x - s.left, y: flight.to.y - s.top });
              setFlight(null);
            }}
          />
        )}
      </AnimatePresence>
    </section>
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
