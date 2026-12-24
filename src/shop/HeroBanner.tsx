import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { banners, catalogueVersion, subscribeCatalogue } from '../data/catalog';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { useShowroom } from '../state/ShowroomContext';
import { asset } from '../utils/format';
import type { SiteBanner } from '../types';

gsap.registerPlugin(ScrollTrigger);

const EVERY_MS = 5000;

type Look = { wide: boolean; tone: [number, number, number] | null };
const FALLBACK: [number, number, number] = [58, 36, 48];

/** The photo's average colour, darkened so white text stays easy to read; null when the browser will not tell. */
function sampleTone(img: HTMLImageElement): [number, number, number] | null {
  try {
    const c = document.createElement('canvas');
    c.width = 12; c.height = 12;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data;
    let r = 0, gr = 0, bl = 0;
    for (let k = 0; k < d.length; k += 4) { r += d[k]; gr += d[k + 1]; bl += d[k + 2]; }
    const px = d.length / 4;
    const rgb: [number, number, number] = [r / px, gr / px, bl / px];
    const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    const k = Math.min(1, 0.3 / Math.max(0.01, lum));
    return rgb.map((v) => Math.round(v * k)) as [number, number, number];
  } catch { return null; }
}

function tone(t: [number, number, number] | null | undefined, mix = 1) {
  const [r, g, b] = (t ?? FALLBACK).map((v) => Math.round(v * mix));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * The banner slider above the shop: the owner's photos, one at a time, with a soft cross-fade and a slow
 * zoom; swipe, arrows or dots to move; "Shop now" opens the piece or the category it is about.
 * Nothing is shown when the owner has no live banners. It never covers the products.
 */
export function HeroBanner() {
  useSyncExternalStore(subscribeCatalogue, catalogueVersion);
  const list = banners;
  const reduce = usePrefersReducedMotion();
  const { openDetail, selectCategory } = useShowroom();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const n = list.length;
  const at = n ? i % n : 0;

  // per photo: is it wide (landscape)? and its own soft colour for the panel beside it
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const learn = useCallback((id: string, img: HTMLImageElement) => {
    setLooks((m) => (m[id] ? m : { ...m, [id]: { wide: img.naturalWidth / Math.max(1, img.naturalHeight) >= 1.4, tone: sampleTone(img) } }));
  }, []);

  const go = useCallback((d: number) => setI((v) => (v + d + n) % Math.max(1, n)), [n]);

  // autoplay (not with reduced motion, not while a finger or pointer rests on it, not in a hidden tab)
  useEffect(() => {
    if (n < 2 || reduce || paused) return;
    const t = window.setInterval(() => { if (!document.hidden) go(1); }, EVERY_MS);
    return () => window.clearInterval(t);
  }, [n, reduce, paused, go]);

  // the next photo is fetched ahead, so a slide never fades into an empty frame
  useEffect(() => {
    if (n < 2) return;
    const img = new Image();
    img.src = asset(list[(at + 1) % n].image);
  }, [at, n, list]);

  // parallax: while the page scrolls past, the picture drifts down more slowly than the page (GSAP ScrollTrigger)
  const section = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!n || reduce || !frame.current || !layer.current) return;
    const ctx = gsap.context(() => {
      gsap.set(layer.current, { scale: 1.08, transformOrigin: '50% 100%' });
      gsap.to(layer.current, {
        yPercent: 10,
        ease: 'none',
        scrollTrigger: {
          trigger: frame.current, start: 'top top', end: 'bottom top', scrub: 0.4,
          // the words rise and fade and the whole banner eases back, all from one scroll value
          onUpdate: (st) => section.current?.style.setProperty('--hp', st.progress.toFixed(3)),
        },
      });
    });
    return () => { ctx.revert(); section.current?.style.removeProperty('--hp'); };
  }, [n, reduce]);

  if (!n) return null;
  const b = list[at];
  const look = looks[b.id];

  const open = (x: SiteBanner) => {
    if (!x.link) return;
    if (x.link.kind === 'product') openDetail(x.link.id);
    else {
      selectCategory(x.link.id);
      document.getElementById('shop-toolbar')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  };

  return (
    <section
      ref={section}
      className="relative mx-auto max-w-[1400px] px-3 md:px-8"
      aria-roledescription="carousel"
      aria-label="Highlights"
      data-testid="hero-banner"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
    >
      <div
        className="glass-panel relative overflow-hidden rounded-[28px] p-1.5"
        style={{ transform: 'scale(calc(1 - var(--hp, 0) * 0.07))', transformOrigin: '50% 0%' }}
        onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; setPaused(true); }}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          setPaused(false);
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => { start.current = null; setPaused(false); }}
      >
        <div ref={frame} className="relative aspect-[4/5] overflow-hidden rounded-[22px] bg-[#efe4dc] touch-pan-y select-none sm:aspect-[16/10] lg:aspect-[2/1]">
          <div ref={layer} className="absolute inset-0 will-change-transform" data-testid="hero-parallax">
          <AnimatePresence initial={false}>
            <motion.div
              key={b.id}
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeInOut' }}
              role="group"
              aria-roledescription="slide"
              aria-label={`${at + 1} of ${n}: ${b.title}`}
              data-testid="hero-slide"
            >
              {/* phones: the photo fills the frame. Wider screens: a portrait photo fills its own panel on the right
                  (cropped a little, never stretched or blurred) beside a calm panel in the photo's own colour;
                  a wide (landscape) photo fills the whole banner. */}
              <div className="absolute inset-0 hidden sm:block" style={{ background: tone(look?.tone, 0.85) }} aria-hidden="true" />
              <div className={`absolute inset-0 overflow-hidden ${look?.wide ? '' : 'sm:left-auto sm:w-[52%] lg:w-[42%]'}`}>
                <motion.img
                  src={asset(b.image)}
                  alt={b.title}
                  draggable={false}
                  onLoad={(e) => learn(b.id, e.currentTarget)}
                  className={`h-full w-full object-cover ${look?.wide ? 'object-[68%_30%] sm:object-[50%_35%]' : 'object-[50%_22%] sm:object-[50%_12%]'}`}
                  initial={reduce ? false : { scale: 1 }}
                  animate={reduce ? undefined : { scale: 1.08 }}
                  transition={{ duration: EVERY_MS / 1000 + 1.5, ease: 'linear' }}
                  fetchPriority={at === 0 ? 'high' : 'auto'}
                />
                {!look?.wide && <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[22%] sm:block" style={{ background: `linear-gradient(90deg, ${tone(look?.tone, 0.85)}, transparent)` }} />}
              </div>
              <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/70 via-black/25 to-transparent ${look?.wide ? 'sm:inset-y-0 sm:right-auto sm:h-full sm:w-[60%] sm:bg-gradient-to-r sm:from-black/60 sm:via-black/25' : 'sm:hidden'}`} />
              <div className="absolute inset-x-0 bottom-0 p-5 pb-12 text-white sm:top-0 sm:right-auto sm:flex sm:w-[48%] sm:flex-col sm:justify-center md:p-10 md:pb-12 md:pl-20 lg:w-[54%]" style={{ transform: 'translateY(calc(var(--hp, 0) * -90px))', opacity: 'calc(1 - var(--hp, 0) * 1.5)' }}>
                <motion.h2
                  key={`t-${b.id}`}
                  className="max-w-[18ch] font-serif text-[clamp(28px,4.4vw,54px)] leading-[1.02] drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]"
                  initial={reduce ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
                >
                  {b.title}
                </motion.h2>
                {b.subtitle && (
                  <motion.p
                    className="mt-2 max-w-[42ch] text-[14.5px] leading-snug text-white/90 md:text-[16px]"
                    initial={reduce ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.7, delay: 0.38, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {b.subtitle}
                  </motion.p>
                )}
                {b.link && (
                  <motion.button
                    type="button"
                    onClick={() => open(b)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    className="btn-gold mt-4 inline-flex min-h-12 items-center self-start rounded-full px-7 text-[14.5px]"
                    initial={reduce ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
                    data-testid="hero-shop-now"
                  >
                    Shop now
                  </motion.button>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
          </div>

          {n > 1 && (
            <>
              <button type="button" aria-label="Previous" onClick={() => go(-1)} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                className="icon-glass absolute top-1/2 left-3 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-ink md:grid"><ChevronLeft size={20} /></button>
              <button type="button" aria-label="Next" onClick={() => go(1)} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                className="icon-glass absolute top-1/2 right-3 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-ink md:grid"><ChevronRight size={20} /></button>
              <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" role="tablist" aria-label="Choose a slide">
                {list.map((x, k) => (
                  <button key={x.id} type="button" role="tab" aria-selected={k === at} aria-label={`Slide ${k + 1}`}
                    onClick={() => setI(k)} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                    className="grid h-6 place-items-center px-0.5">
                    <span className={`block h-1.5 rounded-full transition-all duration-500 ${k === at ? 'w-6 bg-white' : 'w-1.5 bg-white/55'}`} />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
