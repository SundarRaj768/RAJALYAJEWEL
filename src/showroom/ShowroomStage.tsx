import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap, EASE } from '../animations/gsap';
import { DISPLAYS, MODEL_FOCUS, STAGE_H, STAGE_W, cameraFor, coverScale } from './layout';
import type { Viewport } from './layout';
import { DisplayCase } from './DisplayCase';
import { categoryName } from '../data/catalog';
import { asset } from '../utils/format';
import { watchTilt } from './tilt';
import type { CategoryId } from '../types';

interface Props {
  category: CategoryId | null;
  onSelect: (c: CategoryId) => void;
  /** piece shown on the model photo; the camera moves to the model */
  wearId?: string | null;
  /** where the focused display sits on screen (fraction of the viewport) */
  focusAt: { x: number; y: number };
  parallax: boolean;
  /** where the room view rests (phones zoom in a little on the model arch, a little above the title) */
  home?: { x: number; y: number; zoom: number; fx?: number; fy?: number };
  /** phones: the device's tilt moves the layers (on only after the visitor allows it) */
  tilt?: boolean;
  reducedMotion: boolean;
  /** false while the intro covers the showroom */
  revealed: boolean;
}

/**
 * The continuous 2.5D showroom: one stage of layered artwork inside a
 * "camera" that GSAP moves between displays. Layers sit at different
 * depths so pointer movement gives a gentle parallax.
 */
const HOME = { x: 800, y: 450, zoom: 1 };

export function ShowroomStage({ category, onSelect, wearId = null, focusAt, parallax, tilt = false, reducedMotion, revealed, home = HOME }: Props) {
  const homeCam = (vp: { w: number; h: number }) => cameraFor(vp, home, home.zoom, home.fx ?? 0.5, home.fy ?? 0.5);
  const rootRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const displayRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [vp, setVp] = useState<Viewport>({ w: 1280, h: 720 });
  const entered = useRef(false);

  // track viewport of the stage box
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVp({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const base = coverScale(vp);

  // start slightly "outside" the room; the entrance dollies forward
  useLayoutEffect(() => {
    // (skipped when the entrance already ran, e.g. React StrictMode re-running effects in development)
    if (cameraRef.current && !reducedMotion && !entered.current) {
      const c = cameraFor(vp, { x: 800, y: 420 }, 1.35);
      gsap.set(cameraRef.current, c);
      gsap.set(rootRef.current!.querySelectorAll('.sr-display'), { autoAlpha: 0, y: 30 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // entrance: dolly forward into the room, displays rise into place
  useEffect(() => {
    if (!revealed || entered.current || !cameraRef.current) return;
    entered.current = true;
    const target = homeCam(vp);
    const displays = rootRef.current!.querySelectorAll('.sr-display');
    if (reducedMotion) {
      gsap.set(cameraRef.current, target);
      gsap.set(displays, { autoAlpha: 1, y: 0 });
      return;
    }
    const tl = gsap.timeline();
    tl.to(cameraRef.current, { ...target, duration: 1.8, ease: EASE.camera })
      .to(displays, { autoAlpha: 1, y: 0, duration: 0.9, stagger: 0.08, ease: EASE.silk }, 0.5);
    return () => {
      tl.progress(1);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed]);

  // camera moves between displays
  useEffect(() => {
    if (!entered.current || !cameraRef.current) return;
    const spot = wearId ? undefined : DISPLAYS.find((d) => d.category === category);
    const target = wearId
      ? cameraFor(vp, MODEL_FOCUS, MODEL_FOCUS.zoom, focusAt.x, focusAt.y)
      : spot
        ? cameraFor(vp, spot.focus, spot.focus.zoom, focusAt.x, focusAt.y)
        : homeCam(vp);
    gsap.to(cameraRef.current, {
      ...target,
      duration: reducedMotion ? 0 : 1.4,
      ease: EASE.camera,
      overwrite: 'auto',
    });
    // jewellery inside the chosen display rises into view
    if (spot && !reducedMotion) {
      const items = displayRefs.current[spot.category]?.querySelectorAll('.sr-item');
      if (items?.length) {
        gsap.fromTo(items, { y: 14, autoAlpha: 0, scale: 0.9 }, { y: 0, autoAlpha: 1, scale: 1, duration: 0.8, stagger: 0.1, delay: 0.6, ease: EASE.silk, overwrite: 'auto' });
      }
    }
  }, [category, wearId, vp, focusAt.x, focusAt.y, reducedMotion]);

  // tilt parallax (phones): the same layers, moved by how the phone is held (already smoothed in watchTilt)
  useEffect(() => {
    if (!tilt || reducedMotion) return;
    const depths: Record<string, number> = { room: 6, displays: 14, model: 18, front: 30 };
    const layers = Object.entries(depths).map(([k, d]) => ({ d, node: layerRefs.current[k] })).filter((l) => l.node);
    layers.forEach((l) => { l.node!.style.willChange = 'transform'; });
    const stop = watchTilt(({ x, y }) => layers.forEach((l) => gsap.set(l.node!, { x: -x * l.d, y: -y * l.d * 0.5, force3D: true })));
    return () => { stop(); layers.forEach((l) => { gsap.set(l.node!, { x: 0, y: 0 }); l.node!.style.willChange = ''; }); };
  }, [tilt, reducedMotion]);

  // pointer parallax (desktop only)
  useEffect(() => {
    if (!parallax || reducedMotion) return;
    const el = rootRef.current;
    if (!el) return;
    const depths: Record<string, number> = { room: 6, displays: 14, model: 18, front: 34 };
    const movers = Object.entries(depths).map(([k, d]) => {
      const node = layerRefs.current[k];
      return node
        ? { d, x: gsap.quickTo(node, 'x', { duration: 1.2, ease: 'power3' }), y: gsap.quickTo(node, 'y', { duration: 1.2, ease: 'power3' }) }
        : null;
    });
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      movers.forEach((m) => {
        if (!m) return;
        m.x(-nx * m.d);
        m.y(-ny * m.d * 0.5);
      });
    };
    el.addEventListener('pointermove', onMove);
    return () => el.removeEventListener('pointermove', onMove);
  }, [parallax, reducedMotion]);

  return (
    <div ref={rootRef} className="absolute inset-0 overflow-hidden bg-night" data-testid="showroom-stage">
      <div
        className="absolute left-1/2 top-1/2"
        style={{ width: STAGE_W, height: STAGE_H, transform: `translate(-50%, -50%) scale(${base})` }}
      >
        <div ref={cameraRef} className="absolute left-0 top-0 origin-top-left will-change-transform" style={{ width: STAGE_W, height: STAGE_H }}>
          <div ref={(n) => { layerRefs.current.room = n; }} className="absolute inset-[-20px]">
            <img
              src={asset('images/showroom/wall.webp')}
              alt=""
              className="absolute left-[20px] top-[20px]"
              style={{ width: STAGE_W, height: STAGE_H }}
              fetchPriority="high"
              draggable={false}
            />
            <img
              src={asset('images/showroom/floor.webp')}
              alt=""
              className="absolute left-[20px] top-[20px]"
              style={{ width: STAGE_W, height: STAGE_H }}
              draggable={false}
            />
          </div>

          <div ref={(n) => { layerRefs.current.displays = n; }} className="pointer-events-none absolute inset-0">
            {DISPLAYS.filter((d) => d.kind !== 'model').map((spot) => (
              <DisplayCase
                key={spot.category}
                ref={(n) => { displayRefs.current[spot.category] = n; }}
                spot={spot}
                label={categoryName(spot.category)}
                active={category === spot.category}
                dimmed={category !== null && category !== spot.category}
                onSelect={() => onSelect(spot.category)}
              />
            ))}
          </div>

          <div ref={(n) => { layerRefs.current.model = n; }} className="pointer-events-none absolute inset-0">
            {DISPLAYS.filter((d) => d.kind === 'model').map((spot) => (
              <DisplayCase
                key={spot.category}
                ref={(n) => { displayRefs.current[spot.category] = n; }}
                spot={spot}
                label={categoryName(spot.category)}
                active={category === spot.category}
                dimmed={false}
                onSelect={() => onSelect(spot.category)}
                wearId={wearId}
              />
            ))}
          </div>

          <div ref={(n) => { layerRefs.current.front = n; }} className="pointer-events-none absolute inset-[-40px]">
            <img
              src={asset('images/showroom/foreground.webp')}
              alt=""
              className="absolute left-[40px] top-[40px]"
              style={{ width: STAGE_W, height: STAGE_H }}
              draggable={false}
            />
          </div>
        </div>
      </div>
      {/* soft vignette for legibility of overlaid UI */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(33,26,20,0.55)_100%)]" />
    </div>
  );
}
