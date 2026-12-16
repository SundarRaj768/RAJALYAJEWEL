import { forwardRef } from 'react';
import type { DisplaySpot } from './layout';
import { CABINET_SLOTS } from './layout';
import { getProduct, productsFor } from '../data/catalog';
import { ModelStage } from '../studio/ModelStage';
import { useLook } from '../state/lookStore';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { asset } from '../utils/format';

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
    </div>
  );
});

/** Model photo, framed by the centre arch, standing behind a bridal counter.
 *  She wears the visitor's current look (a styling preview, not a try-on). */
function ModelFigure({ wearId }: { wearId: string | null }) {
  // arch interior in this display's coordinates (display spans x 620–980, y 135–650 on the stage)
  const arch = "path('M25 475 L25 155 A155 155 0 0 1 335 155 L335 475 Z')";
  const counterItems = productsFor('bridal').slice(0, 3);
  const current = useLook((s) => s.camera.photo);
  const photo = (wearId && getProduct(wearId)?.look) || current;
  const reduced = usePrefersReducedMotion();
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0" style={{ clipPath: arch, WebkitClipPath: arch }}>
        <div className="absolute inset-x-0 top-0 bottom-[150px]" data-testid="model-figure" data-wearing={wearId ?? ''}>
          <ModelStage photo={photo} focus="full" reducedMotion={reduced} still fit="cover" size="md" className="h-full w-full" />
        </div>
        {/* warm spotlight from above so the photo sits in the room's light */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,236,200,0.18),transparent_60%)]" />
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
