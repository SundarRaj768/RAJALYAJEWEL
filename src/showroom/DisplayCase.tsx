import { forwardRef, useEffect, useState } from 'react';
import { MIRROR_EVENT } from './mirror';
import type { DisplaySpot } from './layout';
import { CABINET_SLOTS } from './layout';
import { getProduct, productsFor } from '../data/catalog';
import { ModelStage } from '../studio/ModelStage';
import { useLook } from '../state/lookStore';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { asset } from '../utils/format';
import { useShowroom } from '../state/ShowroomContext';
import { BrandWear } from './BrandWear';
import { useTryOnAssetsVersion, wearMode } from './wear';
import type { Product } from '../types';

interface Props {
  spot: DisplaySpot;
  label: string;
  active: boolean;
  dimmed: boolean;
  onSelect: () => void;
  wearId?: string | null;
}

/** One display in the showroom: a vitrine, a pedestal or the central model. */
export const DisplayCase = forwardRef<HTMLDivElement, Props>(function DisplayCase(
  { spot, label, active, dimmed, onSelect, wearId = null },
  ref,
) {
  const items = productsFor(spot.category).slice(0, spot.kind === 'cabinet' ? CABINET_SLOTS.length : 1);
  useTryOnAssetsVersion();
  const { setProductIndex, setWearId } = useShowroom();
  const pick = useLook((s) => s.select);
  // once a display is open, each piece in it can be tapped: it goes on the model in the arch
  const wear = (p: Product, i: number) => {
    setProductIndex(i);
    if (!wearMode(p)) return;
    if (p.overlay) pick(p);
    setWearId(p.id);
  };

  return (
    <div
      ref={ref}
      data-display={spot.category}
      className="sr-display pointer-events-auto absolute"
      style={{
        left: spot.x,
        top: spot.y,
        width: spot.w,
        height: spot.h,
        opacity: dimmed ? 0.55 : 1,
        transition: 'opacity 700ms ease',
      }}
    >
      {spot.kind === 'cabinet' && (
        <>
          <img src={asset('images/showroom/cabinet.webp')} alt="" className="absolute inset-0 h-full w-full" draggable={false} />
          {items.map((p, i) => {
            const s = CABINET_SLOTS[i];
            return (
              <img
                key={p.id}
                src={asset(p.cutout)}
                alt=""
                className="sr-item absolute"
                draggable={false}
                style={{ left: s.x - s.s / 2, top: s.y - s.s / 2, width: s.s, height: s.s }}
              />
            );
          })}
        </>
      )}

      {spot.kind === 'pedestal' && (
        <>
          <img src={asset('images/showroom/pedestal.webp')} alt="" className="absolute inset-0 h-full w-full" draggable={false} />
          {items[0] && (
            <img
              src={asset(items[0].cutout)}
              alt=""
              className="sr-item sr-float absolute"
              draggable={false}
              style={{ left: spot.w / 2 - 58, top: -70, width: 116, height: 116 }}
            />
          )}
        </>
      )}

      {spot.kind === 'model' && <ModelFigure wearId={wearId} />}

      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        aria-label={`Explore ${label}`}
        className="group absolute inset-0 cursor-pointer rounded-[6px] outline-none"
        style={{ top: spot.kind === 'pedestal' ? -80 : 0 }}
      >
        <span
          className={`pointer-events-none absolute inset-0 rounded-[6px] border transition-colors duration-500 ${
            spot.kind === 'model'
              ? 'border-transparent group-focus-visible:border-gold'
              : active
                ? 'border-gold/80'
                : 'border-transparent group-hover:border-gold/50 group-focus-visible:border-gold'
          }`}
        />
        <span
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-night/85 px-3 py-1 font-sans text-[9px] tracking-[0.22em] text-on-night uppercase transition-all duration-500 ${
            active ? 'opacity-0' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
          }`}
          style={{ top: spot.kind === 'model' ? -10 : -26 }}
        >
          {label}
        </span>
      </button>

      {active && spot.kind === 'cabinet' && items.map((p, i) => {
        const s = CABINET_SLOTS[i];
        return <PieceButton key={p.id} p={p} onWear={() => wear(p, i)} box={{ left: s.x - s.s / 2, top: s.y - s.s / 2, size: s.s }} />;
      })}
      {active && spot.kind === 'pedestal' && items[0] && (
        <PieceButton p={items[0]} onWear={() => wear(items[0], 0)} box={{ left: spot.w / 2 - 58, top: -70, size: 116 }} />
      )}
      {active && spot.kind !== 'model' && items.some((p) => wearMode(p)) && (
        <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-night/80 px-2 py-0.5 font-sans text-[7px] tracking-[0.16em] text-on-night uppercase"
          style={{ top: spot.kind === 'pedestal' ? -92 : -14 }} data-testid="tap-to-wear-hint">
          Tap a piece · see it on the model
        </span>
      )}
    </div>
  );
});

/** A piece inside an open display: tap to put it on the model (or to show it in the panel when it cannot be worn). */
function PieceButton({ p, onWear, box }: { p: Product; onWear: () => void; box: { left: number; top: number; size: number } }) {
  const can = !!wearMode(p);
  return (
    <button type="button" onClick={onWear} data-testid={`wear-piece-${p.id}`}
      aria-label={can ? `See ${p.name} on the model` : `Show ${p.name}`}
      className="sr-piece absolute z-10 rounded-full outline-none transition-transform duration-300 hover:scale-110 focus-visible:ring-2 focus-visible:ring-gold"
      style={{ left: box.left, top: box.top, width: box.size, height: box.size }}>
      {can && <span className="pointer-events-none absolute inset-[-3px] animate-pulse rounded-full border border-gold/70" aria-hidden="true" />}
    </button>
  );
}

/** Model photo, framed by the centre arch, standing behind a bridal counter.
 *  She wears the visitor's current look (a styling preview, not a try-on). */
function ModelFigure({ wearId }: { wearId: string | null }) {
  // arch interior in this display's coordinates (display spans x 620–980, y 135–650 on the stage)
  const arch = "path('M25 475 L25 155 A155 155 0 0 1 335 155 L335 475 Z')";
  const counterItems = productsFor('bridal').slice(0, 3);
  const current = useLook((s) => s.camera.photo);
  const worn = wearId ? getProduct(wearId) : undefined;
  const how = wearMode(worn);
  const photo = (how === 'look' && worn?.look) || current;
  const reduced = usePrefersReducedMotion();
  // the magic mirror makes the arch glint like glass before the camera opens
  const [glint, setGlint] = useState(0);
  useEffect(() => {
    const on = () => setGlint((g) => g + 1);
    window.addEventListener(MIRROR_EVENT, on);
    return () => window.removeEventListener(MIRROR_EVENT, on);
  }, []);
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0" style={{ clipPath: arch, WebkitClipPath: arch }}>
        <div className="absolute inset-x-0 top-0 bottom-[150px]" data-testid="model-figure" data-wearing={wearId ?? ''}>
          {how === 'tryon' && worn
            ? <BrandWear key={worn.id} productId={worn.id} />
            : <ModelStage photo={photo} focus="full" reducedMotion={reduced} still fit="cover" size="md" headroom className="h-full w-full" />}
        </div>
        {/* warm spotlight from above so the photo sits in the room's light */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,236,200,0.18),transparent_60%)]" />
        {glint > 0 && <div key={glint} className="mirror-glint absolute inset-0" data-testid="mirror-glint" />}
      </div>
      <img src={asset('images/showroom/counter.webp')} alt="" draggable={false} className="absolute" style={{ left: 0, top: 330, width: 360, height: 185 }} />
      {counterItems.map((p, i) => (
        <img
          key={p.id}
          src={asset(p.cutout)}
          alt=""
          draggable={false}
          className="sr-item absolute"
          style={{ left: 64 + i * 90, top: 344, width: 52, height: 52 }}
        />
      ))}
    </div>
  );
}
