import { AnimatePresence, motion } from 'framer-motion';
import { categoryGem } from '../data/categoryGem';
import { Reviews } from './Reviews';
import { TryOnButton } from '../tryon/TryOnButton';
import { uuidOf } from '../data/live';
import { ArrowLeft, ChevronLeft, ChevronRight, MessageCircle, ShoppingBag, Truck, Wallet, RotateCcw, X, Zap } from 'lucide-react';
import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { useSiteSettings } from '../state/siteSettings';
import { stockLine } from '../data/stockText';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useShowroom } from '../state/ShowroomContext';
import { useStore } from '../state/StoreContext';
import { categoryName, getProduct, products } from '../data/catalog';
import { matchScore } from '../utils/recommend';
import { ModelStage } from '../studio/ModelStage';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import type { Product } from '../types';
import { FavouriteButton } from './ProductActions';
import { ProductCard } from './ProductCard';
import { PriceLine } from './PriceLine';
import { asset, formatPrice } from '../utils/format';
import { silk } from '../animations/motion';
import { TRYON } from '../config/features';
import { getBackend } from '../api';
import type { PaymentOptions } from '../domain/orders';

const LIVE = !!import.meta.env.VITE_SUPABASE_URL;

/** Cash on delivery and UPI as the shop has set them (read once). */
let payCache: Promise<PaymentOptions | null> | null = null;
function usePaymentOptions() {
  const [v, setV] = useState<PaymentOptions | null>(null);
  useEffect(() => {
    payCache ??= getBackend().then((b) => b.getPaymentOptions()).catch(() => null);
    let on = true;
    void payCache.then((x) => on && setV(x));
    return () => { on = false; };
  }, []);
  return v;
}

/** Up to eight other pieces: the best matches first, the same kind of piece preferred. */
function similarTo(p: Product, pool: Product[]) {
  return pool
    .filter((x) => x.id !== p.id)
    .map((x) => ({ x, s: matchScore(p, x) + (x.category === p.category ? 5 : 0) }))
    .sort((a, b) => b.s - a.s || a.x.id.localeCompare(b.x.id))
    .slice(0, 8)
    .map((a) => a.x);
}

/** Full-screen product page, routed by #/product/:id so Back works. */
export function ProductDetail() {
  const { detailId, closeDetail } = useShowroom();
  const product = detailId ? getProduct(detailId) : undefined;
  const closeRef = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!product) return;
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    scroller.current?.scrollTo({ top: 0 });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDetail();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [product, closeDetail]);

  return (
    <AnimatePresence>
      {product && (
        <motion.div
          key="detail"
          ref={scroller}
          role="dialog"
          aria-modal="true"
          aria-label={product.name}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
          exit={{ opacity: 0, y: 24, transition: { duration: 0.25 } }}
          className="detail-backdrop fixed inset-0 z-[65] overflow-y-auto text-ink"
          data-testid="product-detail"
        >
          <ProductPage product={product} closeRef={closeRef} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ProductPage({ product, closeRef }: { product: Product; closeRef: React.RefObject<HTMLButtonElement | null> }) {
  const { closeDetail } = useShowroom();
  const { add } = useStore();
  const reduced = usePrefersReducedMotion();
  const imgRef = useRef<HTMLDivElement>(null);
  const pay = usePaymentOptions();
  const out = product.stock === 'out_of_stock';
  const showCount = useSiteSettings((s) => s.showStockCount);
  const line = stockLine(product, showCount, true);
  const similar = similarTo(product, products);
  const buyNow = () => {
    add(product.id, null);
    closeDetail();
    window.setTimeout(() => { window.location.hash = '#/checkout'; }, 50);
  };

  const specs: [string, string | null | undefined][] = [
    ['Product code', product.sku],
    ['Category', categoryName(product.category)],
    ['Material', product.material],
    ['Plating / finish', product.plating],
    ['Colour', product.colour],
    ['Stones', product.stone],
    ['Weight', product.weightGrams ? `${product.weightGrams} g` : null],
    ['Size', product.size],
    ['Dimensions', product.dimensions],
    ['Style', product.style ? product.style[0].toUpperCase() + product.style.slice(1) : null],
    ['Occasion', product.occasion ? product.occasion[0].toUpperCase() + product.occasion.slice(1) : null],
  ];

  return (
    <div className="mx-auto max-w-[1300px] px-4 pt-4 pb-28 md:px-10 md:pt-6 md:pb-16">
      <div className="glass-panel sticky top-2 z-10 flex items-center justify-between gap-3 rounded-full py-1 pr-1 pl-4">
        <button type="button" onClick={closeDetail} className="inline-flex min-h-11 items-center gap-2 text-[14px] font-medium text-ink/85 hover:text-[color:var(--j-ruby)]">
          <ArrowLeft size={17} aria-hidden="true" /> Back to shop
        </button>
        <button ref={closeRef} type="button" onClick={closeDetail} aria-label="Close product details" className="icon-glass grid h-11 w-11 place-items-center rounded-full">
          <X size={18} />
        </button>
      </div>

      <motion.div key={product.id} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { ...silk, delay: 0.1 } }}
        className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-start md:gap-8">
        <div>
          {TRYON && product.overlay ? <Gallery product={product} imgRef={imgRef} extra={<OnModelView product={product} reduced={reduced} />} /> : <Gallery product={product} imgRef={imgRef} />}
        </div>

        <div className="glass-panel rounded-[26px] p-5 md:sticky md:top-20 md:p-7">
          <p className="text-[12px] font-bold tracking-[0.2em] uppercase" style={{ color: categoryGem(product.category).deep }}>{categoryName(product.category)}</p>
          <h1 className="mt-1 font-serif text-[clamp(30px,3.6vw,48px)] leading-[1.06]">{product.name}</h1>
          <div className="mt-4 border-t border-white/80 pt-4">
            <PriceLine product={product} size="lg" />
            <p className={`mt-1.5 text-[14px] font-medium ${line.tone === 'out' ? 'text-[#b3261e]' : line.tone === 'low' ? 'text-[#9a5b00]' : 'text-[#1e6b3a]'}`} data-testid="detail-stock">
              {line.text}
            </p>
          </div>

          <div className="mt-5 grid gap-2.5">
            <button type="button" disabled={out} onClick={() => add(product.id, imgRef.current)} className="btn-gold min-h-12 w-full rounded-full">
              <ShoppingBag size={17} aria-hidden="true" /> {out ? 'Out of stock' : 'Add to Bag'}
            </button>
            <button type="button" disabled={out} onClick={buyNow} data-testid="buy-now"
              className="btn-gold btn-cool min-h-12 w-full rounded-full text-[14px]">
              <Zap size={16} aria-hidden="true" /> Buy now
            </button>
            <div className="flex items-center gap-2">
              <FavouriteButton product={product} tone="light" />
              <span className="text-[13px] text-ink/70">Save for later</span>
            </div>
            <TryOnButton productId={product.id} onOpen={closeDetail} className="w-full border border-ink/25 hover:border-gold" label="Virtual Try-On" />
          </div>

          <ShopInfo pay={pay} name={product.name} sku={product.sku} />

          {product.description && (
            <div className="mt-6">
              <h2 className="text-[15px] font-semibold">About this piece</h2>
              <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink/80">{product.description}</p>
            </div>
          )}
        </div>
      </motion.div>

      <section className="mt-5 grid gap-5 md:mt-8 md:grid-cols-2 md:gap-8" aria-label="Product details">
        <div className="glass-panel rounded-[26px] p-5 md:p-7">
          <h2 className="font-serif text-[26px]"><span className="text-jewel">Product</span> details</h2>
          <dl className="mt-3 grid grid-cols-[minmax(110px,40%)_1fr] gap-y-2.5 border-t border-white/80 pt-4 text-[14px]" data-testid="product-specs">
            {specs.filter(([, v]) => v && String(v).trim()).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-ink/65">{k}</dt><dd className="font-medium">{v}</dd></div>
            ))}
          </dl>
          {!LIVE && <p className="mt-2 text-[12px] text-ink/60">Demo: names, prices and specifications are sample values.</p>}
        </div>
        {product.care && (
          <div className="glass-panel rounded-[26px] p-5 md:p-7">
            <h2 className="font-serif text-[26px] text-jewel">Care</h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-ink/80">{product.care}</p>
          </div>
        )}
      </section>

      {uuidOf(product.id) && <Reviews productId={uuidOf(product.id)!} />}

      {/* phones: price and the two buttons stay in reach while the shopper scrolls the photos and details */}
      <div className="glass-panel fixed inset-x-2 bottom-[max(8px,env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-full py-1.5 pr-1.5 pl-4 md:hidden" data-testid="detail-buybar">
        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-ink">{formatPrice(product.price)}</span>
        <button type="button" disabled={out} onClick={() => add(product.id, imgRef.current)} aria-label={`Add ${product.name} to bag`}
          className="btn-gold min-h-11 shrink-0 rounded-full px-4 text-[13px]">{out ? 'Sold out' : 'Add to Bag'}</button>
        <button type="button" disabled={out} onClick={buyNow} aria-label={`Buy ${product.name} now`}
          className="btn-gold btn-cool min-h-11 shrink-0 rounded-full px-4 text-[13px]">Buy now</button>
      </div>

      {similar.length > 0 && (
        <section className="mt-10" aria-labelledby="similar-title" data-testid="similar-products">
          <h2 id="similar-title" className="font-serif text-[28px]"><span className="text-jewel">Similar</span> products</h2>
          <ul className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-4 lg:gap-5">
            {similar.map((p) => <li key={p.id}><ProductCard product={p} compact /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * Delivery, payment and returns, from what the shop has actually set: delivery charges come from
 * checkout, payment from the checkout settings, and returns are asked about (no return period is
 * promised that the owner has not published).
 */
function ShopInfo({ pay, name, sku }: { pay: PaymentOptions | null; name: string; sku: string }) {
  const site = useSiteSettings();
  const number = storeWhatsApp(site.content);
  const payWays = [pay?.cod_enabled && 'Cash on delivery', pay?.upi_enabled && 'UPI'].filter(Boolean) as string[];
  const row = 'flex items-start gap-3 py-3 text-[14px]';
  return (
    <div className="glass-soft mt-6 divide-y divide-white/80 rounded-2xl px-4" data-testid="shop-info">
      <div className={row}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white shadow" style={{ background: 'linear-gradient(135deg, #0b7650, #0e9fb3)' }}><Truck size={17} aria-hidden="true" /></span><p><b className="font-medium">Delivery</b><br /><span className="text-ink/75">Delivery charges are shown at checkout, before you pay.</span></p></div>
      {payWays.length > 0 && (
        <div className={row}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white shadow" style={{ background: 'linear-gradient(135deg, #2a45b5, #8a3fe0)' }}><Wallet size={17} aria-hidden="true" /></span><p><b className="font-medium">Payment</b><br /><span className="text-ink/75">{payWays.join(' or ')}{pay?.cod_enabled && pay.cod_max_order_minor ? ` (cash on delivery on orders up to ₹${Math.round(pay.cod_max_order_minor / 100).toLocaleString('en-IN')})` : ''}</span></p></div>
      )}
      <div className={row}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white shadow" style={{ background: 'linear-gradient(135deg, #ad1452, #f0603d)' }}><RotateCcw size={17} aria-hidden="true" /></span><p><b className="font-medium">Returns</b><br /><span className="text-ink/75">Please ask us about returns or exchanges before you order.</span></p></div>
      {number && (
        <div className="py-3">
          <a href={chatLink(number, `Hello ${site.name}, I would like to know more about ${name} (${sku}).`)} target="_blank" rel="noreferrer" data-testid="product-whatsapp"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-ink/25 text-[13px] font-medium hover:border-gold">
            <MessageCircle size={15} aria-hidden="true" /> Ask about this piece on WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}

/**
 * Every photo of the piece: a large one (hover to magnify, tap for full screen) with arrows,
 * swipe and thumbnails.
 */
function Gallery({ product, imgRef, extra }: { product: Product; imgRef: React.RefObject<HTMLDivElement | null>; extra?: React.ReactNode }) {
  const photos = product.images.filter(Boolean);
  const count = photos.length + (extra ? 1 : 0);
  const [i, setI] = useState(0);
  const [full, setFull] = useState(false);
  const [origin, setOrigin] = useState<string | null>(null);
  const at = Math.min(i, count - 1);
  const go = (d: number) => setI((x) => (x + d + count) % count);
  const swipe = useRef<number | null>(null);
  const onDown = (e: ReactPointerEvent) => { if (e.pointerType !== 'mouse') swipe.current = e.clientX; };
  const onUp = (e: ReactPointerEvent) => {
    if (swipe.current === null) return;
    const dx = e.clientX - swipe.current;
    swipe.current = null;
    if (Math.abs(dx) > 40 && count > 1) go(dx < 0 ? 1 : -1);
    else setFull(true);
  };
  const isPhoto = at < photos.length;

  return (
    <div data-testid="gallery">
      <div ref={imgRef} className="glass-panel relative overflow-hidden rounded-[26px] p-2">
        {isPhoto ? (
          <div className="relative aspect-square w-full touch-pan-y overflow-hidden rounded-[20px] bg-white select-none" onPointerDown={onDown} onPointerUp={onUp}
            onPointerMove={(e) => { if (e.pointerType !== 'mouse') return; const r = e.currentTarget.getBoundingClientRect(); setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`); }}
            onPointerLeave={() => setOrigin(null)}>
            <img src={asset(photos[at])} alt={`${product.name}, photo ${at + 1} of ${photos.length}`} draggable={false} data-testid="gallery-main"
              className="h-full w-full cursor-zoom-in object-contain p-3 transition-transform duration-300 ease-out"
              style={{ transformOrigin: origin ?? '50% 50%', transform: origin ? 'scale(2.2)' : 'scale(1)' }}
              onClick={(e) => { if (e.detail && swipe.current === null && (e.nativeEvent as PointerEvent).pointerType !== 'touch') setFull(true); }} />
          </div>
        ) : extra}
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute top-1/2 left-2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-day/90 shadow transition hover:scale-110 hover:bg-[#d61f69] hover:text-white"><ChevronLeft size={20} /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute top-1/2 right-2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-day/90 shadow transition hover:scale-110 hover:bg-[#d61f69] hover:text-white"><ChevronRight size={20} /></button>
            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-ink/70 px-2.5 py-0.5 text-[12px] text-day">{at + 1} / {count}</span>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Photos">
          {photos.map((src, k) => (
            <button key={src + k} type="button" onClick={() => setI(k)} aria-label={`Photo ${k + 1}`} aria-current={k === at}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-white transition-all duration-300 hover:-translate-y-0.5 md:h-20 md:w-20 ${k === at ? 'border-[#d61f69] shadow-[0_8px_18px_-8px_#d61f69]' : 'border-ink/10 hover:border-[#8a3fe0]/50'}`}>
              <img src={asset(src)} alt="" loading="lazy" className="h-full w-full object-contain p-1" />
            </button>
          ))}
          {extra && (
            <button type="button" onClick={() => setI(photos.length)} aria-label="On the model" aria-current={at === photos.length}
              className={`h-16 w-16 shrink-0 rounded-xl border-2 bg-night text-[10px] text-on-night md:h-20 md:w-20 ${at === photos.length ? 'border-gold' : 'border-ink/10'}`}>On model</button>
          )}
        </div>
      )}
      <p className="mt-2 text-[12px] text-ink/60">Hover to magnify, or tap the photo to see it full screen and pinch to zoom.</p>
      {full && isPhoto && <Lightbox photos={photos} start={at} name={product.name} onClose={(k) => { setI(k); setFull(false); }} />}
    </div>
  );
}

/** Full-screen photos: pinch or double-tap to zoom, drag to look around, swipe or arrows for the next photo. */
function Lightbox({ photos, start, name, onClose }: { photos: string[]; start: number; name: string; onClose: (at: number) => void }) {
  const [k, setK] = useState(start);
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const [touching, setTouching] = useState(false);
  const pinch = useRef<{ d: number; s: number } | null>(null);
  const lastTap = useRef(0);
  const swipeFrom = useRef<number | null>(null);
  const go = (d: number) => { setK((x) => (x + d + photos.length) % photos.length); setZ({ s: 1, x: 0, y: 0 }); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(k); }
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  const dist = () => { const [a, b] = [...pts.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const down = (e: ReactPointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setTouching(true);
    if (pts.current.size === 2) pinch.current = { d: dist(), s: z.s };
    if (pts.current.size === 1) {
      swipeFrom.current = e.clientX;
      const now = Date.now();
      if (now - lastTap.current < 300) setZ((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }));
      lastTap.current = now;
    }
  };
  const move = (e: ReactPointerEvent) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2 && pinch.current) setZ((v) => ({ ...v, s: Math.min(5, Math.max(1, pinch.current!.s * (dist() / pinch.current!.d))) }));
    else if (pts.current.size === 1 && z.s > 1) setZ((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
  };
  const up = (e: ReactPointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (swipeFrom.current !== null && z.s === 1 && pts.current.size === 0) {
      const dx = e.clientX - swipeFrom.current;
      if (Math.abs(dx) > 50 && photos.length > 1) go(dx < 0 ? 1 : -1);
    }
    if (!pts.current.size) { swipeFrom.current = null; setTouching(false); }
  };
  return (
    <div className="fixed inset-0 z-[80] bg-white" role="dialog" aria-modal="true" aria-label={`${name} photos`} data-testid="lightbox">
      <div className="absolute inset-0 touch-none overflow-hidden" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => setZ((v) => ({ ...v, s: Math.min(5, Math.max(1, v.s * (e.deltaY < 0 ? 1.12 : 1 / 1.12))) }))}>
        <img src={asset(photos[k])} alt={`${name}, photo ${k + 1} of ${photos.length}`} draggable={false}
          className="h-full w-full select-none object-contain" style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`, transition: touching ? 'none' : 'transform 0.2s' }} />
      </div>
      <button type="button" onClick={() => onClose(k)} aria-label="Close photos" className="absolute top-3 right-3 grid h-11 w-11 place-items-center rounded-full bg-ink/80 text-day"><X size={20} /></button>
      {photos.length > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute top-1/2 left-3 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-ink/70 text-day"><ChevronLeft size={22} /></button>
          <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute top-1/2 right-3 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-ink/70 text-day"><ChevronRight size={22} /></button>
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-ink/70 px-3 py-1 text-[13px] text-day">{k + 1} / {photos.length}</span>
        </>
      )}
    </div>
  );
}

/** This piece alone on the model, framed on the right pose (only while model try-on is on). */
function OnModelView({ product, reduced }: { product: Product; reduced: boolean }) {
  return (
    <div className="mx-auto overflow-hidden bg-night">
      <ModelStage photo={product.look} focus={product.id} reducedMotion={reduced} still fit="cover" className="aspect-square w-full" testId="detail-on-model" />
    </div>
  );
}
