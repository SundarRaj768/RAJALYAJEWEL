import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { gsap } from '../animations/gsap';
import { focusFor, lookPhoto, pieceIn, usePlacements } from '../placement';
import { getProduct } from '../data/catalog';
import { PREVIEW_ID, previewLayersFor } from '../placement/preview';
import type { LookPhoto } from '../types';
import { asset } from '../utils/format';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Props {
  /** id of the look photo to show */
  photo: string;
  /** product id to frame, or 'full' for the whole photo */
  focus?: string;
  /** extra zoom from the user's zoom controls */
  zoom?: number;
  reducedMotion: boolean;
  /** 'height' fits the photo to the frame height (desktop); 'cover' fills the frame */
  fit?: 'height' | 'cover';
  /** parts of the frame covered by panels; the camera centres pieces in what is left */
  insets?: Insets;
  /** whole-photo view starts at the top of the photo, so the head is never cut (the showroom arch) */
  headroom?: boolean;
  /** show tappable hotspots on the pieces in the photo */
  hotspots?: boolean;
  /** products currently in the visitor's look (their hotspots show as selected) */
  worn?: string[];
  onHotspot?: (productId: string) => void;
  /** render the camera without transitions (e.g. inside the showroom arch) */
  still?: boolean;
  /** blurred copy of the photo behind it, for frames wider than the photo */
  backdrop?: boolean;
  /** 'md' loads a lighter copy for small frames */
  size?: 'full' | 'md';
  className?: string;
  style?: CSSProperties;
  onMissing?: (photo: string) => void;
  children?: ReactNode;
  testId?: string;
}

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** soft left/right edges when the photo is narrower than the stage */
const EDGE_FADE = 'linear-gradient(to right, transparent, #000 9%, #000 91%, transparent)';

/**
 * A real look photograph with a GSAP "camera". Choosing a piece moves the
 * camera to where that piece is in the photo; choosing a piece from another
 * look cross-fades to that photo. Nothing is drawn over the jewellery: what
 * you see is the piece as it was photographed. Tweens overwrite each other,
 * so quick switching interrupts cleanly instead of stacking timelines.
 */
export function ModelStage({
  photo, focus = 'full', zoom = 1, reducedMotion, fit = 'cover', insets = NO_INSETS, hotspots = false, worn = [], headroom = false,
  onHotspot, still = false, backdrop = false, size: imageSize = 'full', className = '', style, onMissing, children, testId,
}: Props) {
  const config = usePlacements((s) => s.config);
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const id = config.looks[photo] ? photo : config.order[0];
  const cfg = lookPhoto(config, id);
  const reveal = !reducedMotion && !still;
  // a light line sweeps down the stage each time the look photo changes
  const [track, setTrack] = useState({ id, scan: 0 });
  if (track.id !== id) setTrack({ id, scan: reveal ? track.scan + 1 : track.scan });
  const scan = track.scan;

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={frame}
      className={`${/\b(absolute|fixed)\b/.test(className) ? '' : 'relative'} isolate overflow-hidden ${className}`}
      style={style}
      data-safe-x={Math.round(insets.left + (size.w - insets.left - insets.right) / 2)}
      data-safe-y={Math.round(insets.top + (size.h - insets.top - insets.bottom) / 2)}
      data-testid={testId}
      data-photo={id}
      data-focus={focus}
    >
      {backdrop && (
        <img src={asset(cfg.blur)} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-2xl" />
      )}
      <AnimatePresence initial={false}>
        {size.w > 0 && (
          <PhotoLayer key={id} reveal={reveal}>
            <Photo
              id={id}
              cfg={cfg}
              src={imageSize === 'md' ? cfg.medium : cfg.image}
              focus={focus}
              zoom={zoom}
              size={size}
              fit={fit}
              insets={insets}
              headroom={headroom}
              animate={!reducedMotion && !still}
              hotspots={hotspots}
              worn={worn}
              onHotspot={onHotspot}
              onMissing={onMissing}
            />
          </PhotoLayer>
        )}
      </AnimatePresence>
      {scan > 0 && (
        <motion.div
          key={scan}
          aria-hidden="true"
          className="pointer-events-none absolute z-20 h-[3px] rounded-full"
          style={{
            left: insets.left + 12,
            right: insets.right + 12,
            background: 'linear-gradient(90deg, transparent, rgba(255,240,210,0.9) 18%, #fff 50%, rgba(255,240,210,0.9) 82%, transparent)',
            boxShadow: '0 0 18px 5px rgba(255,226,170,0.6), 0 0 60px 20px rgba(255,214,150,0.28)',
          }}
          initial={{ top: '0%', opacity: 0 }}
          animate={{ top: '100%', opacity: [0, 1, 1, 0] }}
          transition={{ duration: SCAN.duration, delay: SCAN.delay, ease: SCAN.ease, opacity: { duration: SCAN.duration, delay: SCAN.delay, times: [0, 0.08, 0.85, 1] } }}
          data-scan-line
        />
      )}
      {children}
    </div>
  );
}

/** Timing of the "putting it on" reveal: the new look is uncovered top to bottom behind the light line. */
const SCAN = { duration: 1.05, delay: 0.35, ease: [0.65, 0, 0.35, 1] as const };

function PhotoLayer({ reveal, children }: { reveal: boolean; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      className="absolute inset-0"
      style={{ zIndex: present ? 2 : 1 }}
      initial={reveal ? { clipPath: 'inset(0% 0% 100% 0%)' } : { opacity: 0 }}
      animate={reveal ? { clipPath: 'inset(0% 0% 0% 0%)', transition: { duration: SCAN.duration, delay: SCAN.delay, ease: SCAN.ease } } : { opacity: 1, transition: { duration: 0 } }}
      exit={{ opacity: 0, transition: { duration: reveal ? 0.25 : 0, delay: reveal ? SCAN.delay + SCAN.duration : 0 } }}
    >
      {children}
    </motion.div>
  );
}

/** Real jewellery layers on the preview model. A new piece is uncovered top to bottom under a light line. */
function PreviewLayers({ ids, animate }: { ids: string[]; animate: boolean }) {
  const layers = previewLayersFor(ids);
  const slots = layers.map((l) => l.slot);
  return (
    <AnimatePresence initial={false} custom={slots}>
      {layers.map((l) => <PreviewLayerItem key={l.key} layer={l} animate={animate} slots={slots} />)}
    </AnimatePresence>
  );
}

const LAYER_T = { duration: 0.8, delay: SCAN.delay, ease: SCAN.ease };

function PreviewLayerItem({ layer: l, animate, slots }: { layer: ReturnType<typeof previewLayersFor>[number]; animate: boolean; slots: string[] }) {
  // the incoming piece paints above the one it replaces
  const present = useIsPresent();
  return (
    <motion.div
      className="pointer-events-none absolute"
      style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, width: `${l.w * 100}%`, height: `${l.h * 100}%`, zIndex: present ? l.z + 1 : l.z }}
      custom={slots}
      // a piece being replaced stays until the new one is revealed; a removed piece fades at once
      variants={{ gone: (current: string[] = []) => ({ opacity: 0, transition: { duration: animate ? 0.25 : 0, delay: animate && current.includes(l.slot) ? LAYER_T.delay + LAYER_T.duration : 0 } }) }}
      exit="gone"
    >
      <motion.img
        src={asset(l.src)}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full"
        style={{ rotate: l.rotation ?? 0, scaleX: l.flipX ? -1 : 1 }}
        initial={animate ? { clipPath: 'inset(0% 0% 100% 0%)' } : { opacity: 0 }}
        animate={animate ? { clipPath: 'inset(0% 0% 0% 0%)', opacity: l.opacity ?? 1, transition: LAYER_T } : { opacity: l.opacity ?? 1, transition: { duration: 0 } }}
        data-layer={present ? l.slot : undefined}
        data-product={present ? l.productId : undefined}
      />
      {animate && (
        <motion.span
          aria-hidden="true"
          className="absolute -inset-x-[8%] h-[2px] rounded-full bg-[linear-gradient(90deg,transparent,#fff6e0_25%,#fff_50%,#fff6e0_75%,transparent)] shadow-[0_0_14px_4px_rgba(255,226,170,0.65)]"
          initial={{ top: '0%', opacity: 0 }}
          animate={{ top: '100%', opacity: [0, 1, 1, 0] }}
          transition={{ ...LAYER_T, opacity: { ...LAYER_T, times: [0, 0.1, 0.85, 1] } }}
        />
      )}
    </motion.div>
  );
}

interface PhotoProps {
  id: string;
  cfg: LookPhoto;
  src: string;
  focus: string;
  zoom: number;
  size: { w: number; h: number };
  fit: 'height' | 'cover';
  insets: Insets;
  headroom: boolean;
  animate: boolean;
  hotspots: boolean;
  worn: string[];
  onHotspot?: (productId: string) => void;
  onMissing?: (photo: string) => void;
}

function Photo({ id, cfg, src, focus, zoom, size, fit, insets, headroom, animate, hotspots, worn, onHotspot, onMissing }: PhotoProps) {
  const camera = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // a photo fading out must not take clicks meant for the one fading in
  const present = useIsPresent();
  const [broken, setBroken] = useState(false);
  const config = usePlacements((s) => s.config);
  const piece = focus === 'full' ? null : pieceIn(config, id, focus) ?? null;
  const target = focusFor(cfg, piece);

  const { w: W, h: H } = size;
  const s0 = fit === 'cover' ? Math.max(W / cfg.width, H / cfg.height) : H / cfg.height;
  const dispW = cfg.width * s0, dispH = cfg.height * s0;
  const left0 = (W - dispW) / 2, top0 = (H - dispH) / 2;

  useLayoutEffect(() => {
    const el = camera.current;
    if (!el) return;
    const z = Math.max(fit === 'cover' ? 1 : 0.6, Math.min(5, target.zoom * zoom));
    const cx = insets.left + (W - insets.left - insets.right) / 2;
    const cy = piece ? insets.top + (H - insets.top - insets.bottom) / 2 : H / 2;
    const place = (k: number) => {
      let x = cx - left0 - k * target.x * dispW;
      let y = cy - top0 - k * target.y * dispH;
      // never open a gap above the photo; in cover mode keep the sides covered too
      if (k * dispH >= H) y = Math.min(y, -top0);
      // headroom: the top of the photo stays in view (whole head, a little space above it)
      if (headroom && !piece) y = -top0;
      if (fit === 'cover' && k * dispW >= W) x = Math.min(-left0, Math.max(W - left0 - k * dispW, x));
      return { x, y, scale: k, '--inv': 1 / k };
    };
    const to = place(z);
    if (!animate) gsap.set(el, { ...to, transformOrigin: '0 0' });
    else if (first.current) gsap.fromTo(el, { ...place(z * 1.06), transformOrigin: '0 0' }, { ...to, duration: 1.1, ease: 'power3.out', overwrite: 'auto' });
    else gsap.to(el, { ...to, duration: 0.95, ease: 'power3.inOut', overwrite: 'auto' });
    el.dataset.zoom = z.toFixed(2);
    first.current = false;
  }, [target.x, target.y, target.zoom, zoom, W, H, dispW, dispH, left0, top0, insets.left, insets.right, insets.top, insets.bottom, fit, animate, piece, headroom]);

  return (
    <div
      ref={camera}
      className="absolute will-change-transform"
      style={{ left: left0, top: top0, width: dispW, height: dispH, transformOrigin: '0 0', pointerEvents: present ? undefined : 'none' }}
      aria-hidden={present ? undefined : true}
      data-camera={present ? '' : 'leaving'}
    >
      {broken ? (
        <div className="grid h-full w-full place-items-center bg-night text-[13px] text-on-night/70" role="status">Look photo unavailable</div>
      ) : (
        <img
          src={asset(src)}
          alt={id === PREVIEW_ID ? 'Preview model wearing the selected jewellery' : `Model wearing the ${cfg.title.split('·')[1]?.trim() ?? 'look'} with an ${cfg.saree.toLowerCase()} saree`}
          draggable={false}
          className="absolute inset-0 h-full w-full select-none"
          style={fit === 'height' ? { maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE } : undefined}
          data-look-photo={id}
          onError={() => { setBroken(true); onMissing?.(id); }}
        />
      )}
      {id === PREVIEW_ID && <PreviewLayers ids={worn} animate={animate} />}
      {piece && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-[12%] border-gold-light/80 shadow-[0_0_40px_rgba(227,199,138,0.25)] transition-opacity duration-700"
          style={{
            left: `${(piece.x - piece.w * 0.08) * 100}%`,
            top: `${(piece.y - piece.h * 0.08) * 100}%`,
            width: `${piece.w * 116}%`,
            height: `${piece.h * 116}%`,
            borderWidth: 'calc(1.5px * var(--inv, 1))',
            borderStyle: 'solid',
          }}
          data-focus-frame={piece.productId}
        />
      )}
      {hotspots && present &&
        cfg.pieces.filter((p) => p.hotspot && p.productId !== focus).map((p) => {
          const product = getProduct(p.productId);
          if (!product) return null;
          const on = worn.includes(p.productId);
          return (
            <button
              key={p.productId}
              type="button"
              onClick={() => onHotspot?.(p.productId)}
              aria-label={`${product.name}${on ? ', in your look' : ''}`}
              aria-pressed={on}
              className="group absolute z-10 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${(p.x + p.w / 2) * 100}%`, top: `${(p.y + p.h / 2) * 100}%` }}
              data-hotspot={p.productId}
            >
              <span className="relative block h-11 w-11" style={{ transform: 'scale(var(--inv, 1))' }}>
                <span className={`absolute inset-[13px] rounded-full ${on ? 'bg-gold' : 'bg-day/90'} shadow-[0_0_0_4px_rgba(33,26,20,0.35)] transition-transform group-hover:scale-125`} />
                {!on && <span className="absolute inset-[9px] animate-ping rounded-full border border-gold-light/80 [animation-duration:2.4s]" />}
                <span className="pointer-events-none absolute top-1/2 left-full ml-1 -translate-y-1/2 whitespace-nowrap rounded-full bg-night/85 px-2.5 py-1 text-[11px] text-on-night opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  {product.name}
                </span>
              </span>
            </button>
          );
        })}
    </div>
  );
}
