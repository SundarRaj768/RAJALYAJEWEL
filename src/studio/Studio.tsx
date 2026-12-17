import { AnimatePresence, motion } from 'framer-motion';
import { TryOnButton } from '../tryon/TryOnButton';
import { Camera, ChevronDown, Eye, Heart, Minus, Plus, RotateCcw, ShoppingBag, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { categoryName, getProduct, productsFor, stockLabel } from '../data/catalog';
import { useLook } from '../state/lookStore';
import { useStore } from '../state/StoreContext';
import { useShowroom } from '../state/ShowroomContext';
import { usePlacements } from '../placement';
import { useIsMobile, useMediaQuery, usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { lookProductIds, lookTotal } from '../state/lookEngine';
import { FavouriteButton } from '../components/ProductActions';
import { SafeImage } from '../components/SafeImage';
import { formatPrice } from '../utils/format';
import type { Product } from '../types';
import { ModelStage } from './ModelStage';
import { CategoryChips, CategoryRail, CollectionGallery } from './CollectionGallery';
import { LookSummary } from './LookSummary';
import { ProductInfo } from './ProductInfo';
import { hasPreview } from '../placement/preview';
import type { StageMode } from '../state/lookStore';

const DESKTOP_INSETS = { top: 96, right: 420, bottom: 300, left: 170 };
const TABLET_INSETS = { top: 96, right: 340, bottom: 300, left: 130 };
const MOBILE_INSETS = { top: 40, right: 0, bottom: 0, left: 0 };

/** "Build Your Look" studio: real look photographs, collections and the look summary. */
export function Studio() {
  const mobile = useIsMobile();
  const wide = useMediaQuery('(min-width: 1280px)');
  const reduced = usePrefersReducedMotion();
  const { look, camera, zoom, category, productId, setProductId, select } = useLook();
  const [missing, setMissing] = useState<string[]>([]);
  const worn = lookProductIds(look);
  const fallbackList = category === 'looks' ? [] : productsFor(category);
  const product = (productId && getProduct(productId)) || (camera.focus !== 'full' && getProduct(camera.focus)) || fallbackList[0] || getProduct(worn[0] ?? '') || productsFor('necklaces')[0];
  const onHotspot = (id: string) => {
    const p = getProduct(id);
    if (!p) return;
    setProductId(id);
    select(p);
  };
  const photoMissing = missing.includes(camera.photo);

  // no pieces published yet (a new shop): nothing to style
  if (!product) {
    return (
      <section id="studio" aria-labelledby="studio-title" className="bg-night px-6 py-24 text-center text-on-night" data-testid="studio-empty">
        <h2 id="studio-title" className="font-serif text-[clamp(28px,3vw,40px)]">Build Your Look</h2>
        <p className="mx-auto mt-3 max-w-md text-[15px] opacity-75">The collection appears here as soon as pieces are added to the shop.</p>
      </section>
    );
  }

  const stage = (
    <ModelStage
      photo={camera.photo}
      focus={camera.focus}
      zoom={zoom}
      reducedMotion={reduced}
      fit={mobile ? 'cover' : 'height'}
      insets={mobile ? MOBILE_INSETS : wide ? DESKTOP_INSETS : TABLET_INSETS}
      hotspots
      worn={worn}
      onHotspot={onHotspot}
      backdrop={!mobile}
      onMissing={(id) => setMissing((m) => (m.includes(id) ? m : [...m, id]))}
      testId="studio-model"
      className={mobile ? 'h-[64svh] min-h-[430px] w-full' : 'absolute inset-0'}
    >
      {mobile && <StageControls mobile />}
      <PreviewNotice product={product} />
    </ModelStage>
  );

  if (mobile) return <MobileStudio stage={stage} product={product} missing={photoMissing} />;

  return (
    <section id="studio" aria-labelledby="studio-title" className="relative h-[clamp(820px,100svh,1020px)] overflow-hidden bg-night text-on-night">
      {stage}
      {/* soften the edges so the panels read against any photo */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-[30%] bg-gradient-to-r from-night/85 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-[34%] bg-gradient-to-l from-night/85 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[330px] bg-gradient-to-t from-night2 via-night2/92 to-transparent" />

      <h2 id="studio-title" className="sr-only">Build Your Look styling studio</h2>
      <CategoryRail className="absolute top-24 left-5 z-10 xl:left-8" />
      <StageControls />
      <aside aria-label="Your look" className="no-scrollbar absolute top-24 right-5 z-10 max-h-[calc(100%-96px-310px)] w-[310px] overflow-y-auto rounded-[24px] xl:right-8 xl:w-[360px]">
        <LookSummary />
      </aside>
      <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-5 xl:px-8 xl:pb-6">
        <CollectionGallery aside={category !== 'looks' && <PieceCard product={product} missing={photoMissing} />} />
      </div>
    </section>
  );
}

/** "Real photos" (each piece as photographed) or "Preview model" (one model, real pieces placed on her). */
function ModeToggle({ className = '' }: { className?: string }) {
  const { mode, setMode } = useLook();
  const opts: { id: StageMode; label: string }[] = [
    { id: 'photo', label: 'Real photos' },
    { id: 'preview', label: 'Preview model' },
  ];
  return (
    <div role="group" aria-label="Stage view" className={`flex rounded-full border border-gold/40 bg-night/75 p-1 backdrop-blur ${className}`} data-testid="mode-toggle">
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={mode === o.id}
          onClick={() => setMode(o.id)}
          className={`min-h-9 flex-1 whitespace-nowrap rounded-full px-4 text-[12.5px] font-medium transition-colors ${mode === o.id ? 'bg-gold text-ink' : 'text-on-night/85 hover:text-gold-light'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On the preview model, say so when the chosen piece can only be seen on its real photo. */
function PreviewNotice({ product }: { product: Product }) {
  const { mode, setMode, productId } = useLook();
  if (mode !== 'preview' || !productId || productId !== product.id || hasPreview(product.id)) return null;
  return (
    <div className="absolute inset-x-0 top-[60%] z-20 flex justify-center px-4" data-testid="preview-missing">
      <div className="studio-glass flex max-w-[420px] items-center gap-3 rounded-[18px] px-4 py-3 text-[13px] text-on-night" role="status">
        <span>{product.name} isn’t on the preview model yet.</span>
        <button type="button" onClick={() => setMode('photo')} className="btn-gold min-h-9 shrink-0 px-3 text-[12.5px]">See real photo</button>
      </div>
    </div>
  );
}

/** Caption, zoom and reset for the photo stage. */
function StageControls({ mobile = false }: { mobile?: boolean }) {
  const { zoom, setZoom, camera, mode } = useLook();
  const config = usePlacements((s) => s.config);
  const n = config.order.indexOf(camera.photo) + 1;
  const title = config.looks[camera.photo]?.title ?? '';
  const btn = 'grid h-11 w-11 place-items-center rounded-full bg-night/75 text-on-night backdrop-blur hover:text-gold-light';
  return (
    <>
      <p
        className={`pointer-events-none absolute z-10 flex items-center gap-2 rounded-full bg-night/70 px-3 py-1.5 text-[11.5px] text-on-night/90 backdrop-blur ${mobile ? 'top-3 left-3 max-w-[78%]' : 'top-[100px] left-[130px] xl:left-[170px]'}`}
        data-testid="look-caption"
      >
        <Camera size={13} className="shrink-0 text-gold-light" aria-hidden="true" />
        <span className="truncate">{mode === 'preview' ? 'Preview model · real jewellery placed digitally' : `Look ${String(n).padStart(2, '0')} · ${title}`}</span>
      </p>
      {!mobile && <ModeToggle className="absolute top-[96px] right-[340px] z-10 xl:right-[410px]" />}
      <div className={`absolute z-10 flex flex-col gap-2 ${mobile ? 'right-3 bottom-3' : 'right-[338px] bottom-[326px] xl:right-[408px]'}`}>
        <button type="button" onClick={() => setZoom(zoom + 0.25)} aria-label="Zoom in" className={btn}><Plus size={18} /></button>
        <button type="button" onClick={() => setZoom(zoom - 0.25)} aria-label="Zoom out" className={btn}><Minus size={18} /></button>
        <button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom" className={btn}><RotateCcw size={16} /></button>
      </div>
    </>
  );
}

/** Compact card for the piece in focus (desktop). Full details open in the product view. */
function PieceCard({ product, missing }: { product: Product; missing: boolean }) {
  const { look, select, removeProduct } = useLook();
  const { add } = useStore();
  const { openDetail } = useShowroom();
  const img = useRef<HTMLImageElement>(null);
  const on = lookProductIds(look).includes(product.id);
  const out = product.stock === 'out_of_stock';
  return (
    <div className="studio-glass relative z-20 w-[min(620px,48%)] min-w-[440px] shrink-0 rounded-[20px] p-2.5" data-testid="studio-info">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={product.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }} className="flex items-center gap-3">
          <SafeImage ref={img} src={product.thumb} alt={product.name} className="h-[60px] w-[60px] shrink-0 rounded-[12px] object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] tracking-[0.18em] text-champagne uppercase">{product.collection} · {categoryName(product.category)}</p>
            <p className="truncate font-serif text-[19px] leading-tight text-on-night" data-testid="studio-product-name">{product.name}</p>
            <p className="truncate text-[12.5px]">
              <span className="font-medium text-gold-light">{formatPrice(product.price)}</span>
              <span className="text-on-night/75"> · {stockLabel[product.stock]}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => (on ? removeProduct(product.id) : select(product))} aria-pressed={on} className={`flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12.5px] ${on ? 'border-gold bg-gold/15 text-gold-light' : 'border-on-night/25 text-on-night hover:border-gold'}`}>
              {on ? <><X size={13} aria-hidden="true" /> In my look</> : <><Plus size={13} aria-hidden="true" /> Add to look</>}
            </button>
            <button type="button" disabled={out} onClick={() => add(product.id, img.current, 1)} aria-label={`Add ${product.name} to bag`} className="grid h-10 w-10 place-items-center rounded-full bg-gold text-ink disabled:opacity-40">
              <ShoppingBag size={16} />
            </button>
            <FavouriteButton product={product} className="h-10 w-10" />
            <button type="button" onClick={() => openDetail(product.id)} aria-label={`View details of ${product.name}`} className="grid h-10 w-10 place-items-center rounded-full border border-on-night/25 text-on-night hover:border-gold">
              <Eye size={16} aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
      {missing && <p className="mt-2 text-[12.5px] text-red-200" role="status">The look photo is missing, so this piece can’t be shown on the model.</p>}
    </div>
  );
}

function MobileStudio({ stage, product, missing }: { stage: React.ReactNode; product: Product; missing: boolean }) {
  const { look, infoOpen, setInfoOpen } = useLook();
  const { count, openBag, setWishlistOpen, favourites } = useStore();
  const [lookOpen, setLookOpen] = useState(false);
  const [inView, setInView] = useState(false);
  const section = useRef<HTMLElement>(null);
  const ids = lookProductIds(look);
  const total = lookTotal(look, (id) => getProduct(id)?.price);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.15 });
    if (section.current) io.observe(section.current);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={section} id="studio" aria-labelledby="studio-title" className="relative bg-night pt-20 pb-28 text-on-night">
      <div className="px-4">
        <p className="eyebrow">Styling studio</p>
        <h2 id="studio-title" className="mt-1 font-serif text-[34px] leading-none">Build Your Look</h2>
        <TryOnButton className="mt-3 border border-gold/40 px-4" label="Try on yourself" />
        <p className="mt-2 text-[13px] text-on-night/70">Real jewellery, photographed as worn. Tap a gold dot or a piece below to add it to your look.</p>
      </div>
      <div className="mt-4 overflow-hidden">{stage}</div>

      <div className="mt-3 px-4"><ModeToggle /></div>
      <div className="mt-4">
        <CollectionGallery compact />
      </div>

      <div className="mt-4 flex items-center gap-2 px-4">
        <button type="button" onClick={() => setLookOpen((v) => !v)} aria-expanded={lookOpen} className="flex min-h-11 flex-1 items-center justify-between rounded-full border border-gold/35 px-4 text-[13px]" data-testid="mobile-look-toggle">
          <span>Your look · {ids.length} {ids.length === 1 ? 'piece' : 'pieces'}</span>
          <span className="text-gold-light">{formatPrice(total)}</span>
        </button>
        <button type="button" onClick={() => setWishlistOpen(true)} aria-label={`Open wishlist, ${favourites.length} saved`} className="relative grid h-11 w-11 place-items-center rounded-full border border-gold/35">
          <Heart size={17} />
          {favourites.length > 0 && <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-semibold text-ink">{favourites.length}</span>}
        </button>
      </div>
      <AnimatePresence>
        {lookOpen && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden px-4 pt-3">
            <LookSummary />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mx-4 mt-3 rounded-[22px] border border-gold/20 bg-black/20">
        <button type="button" onClick={() => setInfoOpen(!infoOpen)} aria-expanded={infoOpen} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left" data-testid="mobile-info-toggle">
          <span className="min-w-0">
            <span className="block truncate font-serif text-[19px]">{product.name}</span>
            <span className="text-[12.5px] text-gold-light">{formatPrice(product.price)}</span>
          </span>
          <ChevronDown size={18} className={`shrink-0 transition-transform ${infoOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <AnimatePresence initial={false}>
          {infoOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden px-4 pb-4">
              <ProductInfo product={product} missing={missing} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {inView && (
          <motion.div
            key="bar"
            initial={{ y: 90 }}
            animate={{ y: 0 }}
            exit={{ y: 90 }}
            className="fixed inset-x-0 bottom-0 z-30 border-t border-gold/20 bg-night/95 py-1.5 pr-[72px] backdrop-blur-md"
            data-testid="mobile-category-bar"
          >
            <CategoryChips compact />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {inView && (
          <motion.button
            type="button"
            onClick={openBag}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            aria-label={`Open shopping bag, ${count} items`}
            className="fixed right-3 bottom-2.5 z-40 grid h-14 w-14 place-items-center rounded-full bg-gold text-ink shadow-xl"
            data-testid="floating-bag"
          >
            <ShoppingBag size={20} />
            {count > 0 && <span className="absolute -top-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full bg-night px-1 text-[11px] font-semibold text-on-night">{count}</span>}
          </motion.button>
        )}
      </AnimatePresence>
    </section>
  );
}
