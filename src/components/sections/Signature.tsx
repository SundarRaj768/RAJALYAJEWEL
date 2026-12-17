import { AnimatePresence, motion } from 'framer-motion';
import { Rotate3d, Image as ImageIcon } from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { featuredProducts as allFeatured, categoryName, stockLabel } from '../../data/catalog';
import { useCatalogueVersion } from '../../data/useCatalogue';
import type { Product } from '../../types';
import { gsap } from '../../animations/gsap';
import { useScrollEffects } from '../../animations/useScrollEffects';
import { usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import { useDeviceProfile } from '../../hooks/useDeviceProfile';
import { ProductActions } from '../ProductActions';
import { asset, formatPrice } from '../../utils/format';

const RingViewer = lazy(() => import('../../three/RingViewer'));
const INTERVAL = 6500;
/** Wide editorial photos made for the sample pieces; any other piece uses its own main photo. */
const EDITORIAL = new Set(['bc-tara-tennis', 'bd-maharani-emerald', 'bg-navaratna', 'er-mayil-jhumka', 'nk-kamala-pendant', 'nk-lakshmi-emerald', 'nk-rani-kundan', 'nk-tara-riviera']);
const wide = (p: Product) => (EDITORIAL.has(p.id) ? `images/editorial/signature-${p.id}.webp` : p.images[0] ?? p.thumb);

/** Shown only when the shop has featured pieces. */
export function Signature() {
  useCatalogueVersion();
  const featured = allFeatured.slice(0, 6);
  if (!featured.length) return null;
  return <SignatureShow key={featured.map((p) => p.id).join()} featuredProducts={featured} />;
}

/** Signature pieces with cinematic mask transitions; optional 3D view where a 3D asset exists. */
function SignatureShow({ featuredProducts }: { featuredProducts: Product[] }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const { webgl, lowPower } = useDeviceProfile();
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [show3d, setShow3d] = useState(false);
  useScrollEffects(section, reduced);

  const product = featuredProducts[index];
  const can3d = !!product.model3d && webgl && !lowPower;

  const go = (i: number) => {
    const next = (i + featuredProducts.length) % featuredProducts.length;
    if (next === index) return;
    setPrev(index);
    setIndex(next);
    setShow3d(false);
  };

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.3 });
    if (section.current) io.observe(section.current);
    return () => io.disconnect();
  }, []);

  // auto-advance while visible
  useEffect(() => {
    if (paused || !inView || show3d || reduced) return;
    const t = window.setTimeout(() => go(index + 1), INTERVAL);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused, inView, show3d, reduced]);

  // cinematic wipe of the incoming image over the outgoing one
  useEffect(() => {
    if (prev === null || !stage.current) return;
    const incoming = stage.current.querySelector<HTMLElement>('[data-slide="in"]');
    if (!incoming || reduced) return;
    const tl = gsap.timeline();
    tl.fromTo(incoming, { clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0%)', duration: 1.3, ease: 'expo.inOut' })
      .fromTo(incoming.querySelector('img'), { scale: 1.18, xPercent: 6 }, { scale: 1, xPercent: 0, duration: 1.8, ease: 'expo.out' }, 0);
    return () => {
      tl.kill();
    };
  }, [index, prev, reduced]);

  return (
    <section ref={section} id="signature" className="relative bg-emerald py-20 text-on-night md:py-28">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10">
        <p className="eyebrow" data-reveal>Signature collection</p>
        <h2 data-words className="mt-2 max-w-[18ch] font-serif text-[clamp(40px,5vw,72px)] leading-[1]">
          Pieces we are known for
        </h2>

        <div
          className="mt-10 grid gap-8 lg:grid-cols-[1.45fr_1fr] lg:gap-14"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={() => setPaused(false)}
        >
          <div ref={stage} className="relative aspect-[16/11] overflow-hidden rounded-[28px] bg-emerald-deep" data-reveal>
            {prev !== null && (
              <div className="absolute inset-0" data-slide="out">
                <img src={asset(wide(featuredProducts[prev]))} alt="" className="h-full w-full object-cover" />
              </div>
            )}
            <div key={product.id} className="absolute inset-0" data-slide="in">
              <img
                src={asset(wide(product))}
                alt={product.name}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </div>
            {show3d && can3d && (
              <div className="absolute inset-0">
                <Suspense fallback={<div className="grid h-full place-items-center text-[13px] text-on-night/70">Loading 3D view…</div>}>
                  <RingViewer autoRotate={!reduced} />
                </Suspense>
                <p className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-night/60 px-3 py-1 text-[12px] text-on-night/80">
                  Drag to rotate · 3D preview model
                </p>
              </div>
            )}
            {product.model3d && (
              <div className="absolute top-4 right-4">
                {can3d ? (
                  <button
                    type="button"
                    onClick={() => setShow3d((s) => !s)}
                    aria-pressed={show3d}
                    className="flex min-h-11 items-center gap-2 rounded-full bg-day/90 px-4 text-[13px] font-medium text-ink backdrop-blur"
                  >
                    {show3d ? <ImageIcon size={16} /> : <Rotate3d size={16} />} {show3d ? 'Photo' : 'View in 3D'}
                  </button>
                ) : (
                  <span className="rounded-full bg-night/60 px-3 py-2 text-[12px] text-on-night/80">3D view needs WebGL on a capable device</span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col">
            <AnimatePresence mode="wait">
              <motion.div
                key={product.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.7, delay: 0.25 } }}
                exit={{ opacity: 0, y: -10, transition: { duration: 0.25 } }}
              >
                <p className="text-[12px] tracking-[0.22em] text-champagne uppercase">{categoryName(product.category)}</p>
                <h3 className="mt-2 font-serif text-[clamp(32px,3.2vw,46px)] leading-[1.05]">{product.name}</h3>
                <p className="mt-3 flex items-baseline gap-4">
                  <span className="text-[20px] text-gold-light">{formatPrice(product.price)}</span>
                  <span className="text-[13px] text-on-night/65">{stockLabel[product.stock]}</span>
                </p>
                <p className="mt-4 max-w-[46ch] text-[15.5px] leading-relaxed text-on-night/75">{product.description}</p>
                <div className="mt-6">
                  <ProductActions product={product} imageRef={stage} />
                </div>
              </motion.div>
            </AnimatePresence>

            <ol className="mt-auto pt-10" aria-label="Signature pieces">
              {featuredProducts.map((p, i) => (
                <li key={p.id} className="border-t border-on-night/12">
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === index}
                    className={`relative flex min-h-12 w-full items-center justify-between py-3 text-left transition-colors ${
                      i === index ? 'text-on-night' : 'text-on-night/70 hover:text-on-night'
                    }`}
                  >
                    <span className="font-serif text-[19px]">{p.name}</span>
                    <span className="text-[12px] tabular-nums">0{i + 1}</span>
                    {i === index && !paused && inView && !show3d && !reduced && (
                      <motion.span
                        key={`bar-${index}`}
                        className="absolute bottom-0 left-0 h-px bg-gold"
                        initial={{ width: '0%' }}
                        animate={{ width: '100%' }}
                        transition={{ duration: INTERVAL / 1000, ease: 'linear' }}
                      />
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
