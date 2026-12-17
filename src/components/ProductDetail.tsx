import { AnimatePresence, motion } from 'framer-motion';
import { Reviews } from './Reviews';
import { TryOnButton } from '../tryon/TryOnButton';
import { uuidOf } from '../data/live';
import { ArrowRight, MessageCircle, X } from 'lucide-react';
import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { useSiteSettings } from '../state/siteSettings';
import { useEffect, useRef, useState } from 'react';
import { useShowroom } from '../state/ShowroomContext';
import { categoryName, getProduct, products, stockLabel } from '../data/catalog';
import { bridalMatchingSets, perfectPairings, similarDesigns } from '../utils/recommend';
import { useLook } from '../state/lookStore';
import { ModelStage } from '../studio/ModelStage';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { SafeImage } from './SafeImage';
import { Sparkles } from 'lucide-react';
import type { Product } from '../types';
import { ProductActions } from './ProductActions';
import { ZoomImage } from './ZoomImage';
import { asset, formatPrice } from '../utils/format';
import { silk } from '../animations/motion';
import { lookImage } from '../placement';


/** Full-screen product view, routed by #/product/:id so Back works. */
export function ProductDetail() {
  const { detailId, closeDetail, openDetail } = useShowroom();
  const product = detailId ? getProduct(detailId) : undefined;
  const imgRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState({ id: '', i: 0 });
  const imageIndex = view.id === detailId ? view.i : 0;
  const setImageIndex = (i: number) => setView({ id: detailId ?? '', i });

  useEffect(() => {
    if (!product) return;
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDetail();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [product, closeDetail]);

  const reduced = usePrefersReducedMotion();
  const { select, setCategory, setProductId } = useLook();
  const views = product ? ['studio', ...(product.images[1] ? ['velvet'] : []), ...(product.overlay ? ['model'] : [])] : [];
  const groups: { title: string; items: Product[] }[] = product
    ? [
        { title: 'Perfect pairings', items: perfectPairings(product, products) },
        { title: 'Similar designs', items: similarDesigns(product, products) },
        ...(product.category === 'bridal' || product.occasion === 'wedding' ? [{ title: 'Bridal matching sets', items: bridalMatchingSets(product, products) }] : []),
      ].filter((g) => g.items.length)
    : [];
  const previewOnModel = () => {
    if (!product) return;
    select(product);
    setCategory(product.category);
    setProductId(product.id);
    closeDetail();
    window.setTimeout(() => document.getElementById('studio')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }), 400);
  };

  return (
    <AnimatePresence>
      {product && (
        <motion.div
          key="detail"
          role="dialog"
          aria-modal="true"
          aria-label={product.name}
          initial={{ clipPath: 'inset(100% 0 0 0)' }}
          animate={{ clipPath: 'inset(0% 0 0 0)', transition: { duration: 0.8, ease: [0.76, 0, 0.24, 1] } }}
          exit={{ clipPath: 'inset(0 0 100% 0)', transition: { duration: 0.6, ease: [0.76, 0, 0.24, 1] } }}
          className="fixed inset-0 z-[65] overflow-y-auto bg-day text-ink"
          data-testid="product-detail"
        >
          <div className="mx-auto max-w-[1300px] px-5 pt-6 pb-16 md:px-10">
            <div className="flex items-center justify-between">
              <p className="text-[12px] tracking-[0.24em] text-ink/75 uppercase">{categoryName(product.category)}</p>
              <button ref={closeRef} type="button" onClick={closeDetail} aria-label="Close product details" className="grid h-11 w-11 place-items-center rounded-full border border-ink/15 hover:border-gold">
                <X size={18} />
              </button>
            </div>
            <motion.div
              key={product.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0, transition: { ...silk, delay: 0.35 } }}
              className="mt-6 grid gap-10 md:grid-cols-[1.1fr_1fr] md:gap-16"
            >
              <div>
                {views[imageIndex] === 'model' ? (
                  <OnModelView product={product} reduced={reduced} />
                ) : (
                  <ZoomImage
                    ref={imgRef}
                    src={asset(views[imageIndex] === 'velvet' ? product.images[1] : product.images[0])}
                    alt={product.name}
                    eager
                    zoom={2}
                    className="aspect-square w-full rounded-[28px] bg-night object-cover"
                  />
                )}
                <div className="mt-3 flex gap-3" role="group" aria-label="Views">
                  {views.map((v, i) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setImageIndex(i)}
                      aria-label={v === 'studio' ? 'Close-up' : v === 'velvet' ? 'Detail' : 'On the model'}
                      aria-current={i === imageIndex}
                      className={`h-20 w-20 overflow-hidden rounded-2xl border ${i === imageIndex ? 'border-gold' : 'border-ink/10'} ${v === 'model' ? 'bg-night' : ''}`}
                    >
                      {v === 'model' ? (
                        <span className="relative block h-full w-full">
                          <img src={asset(lookImage(product.look, 'thumb') || product.modelImage || product.overlay || '')} alt="" className="h-full w-full object-cover object-top" />
                          <span className="absolute inset-x-0 bottom-0 bg-night/75 py-0.5 text-center text-[10px] text-on-night">On model</span>
                        </span>
                      ) : (
                        <SafeImage src={v === 'velvet' ? product.images[1] : product.images[0]} alt="" className="h-full w-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[12px] text-ink/75">Real photographs of this piece as worn. Hover or tap and hold to look closer. Names, prices and specifications are demo values.</p>
              </div>
              <div className="md:pt-6">
                <h1 className="font-serif text-[clamp(38px,4.4vw,60px)] leading-[1.02]">{product.name}</h1>
                <p className="mt-4 flex items-baseline gap-3 text-[24px] font-medium">
                  {formatPrice(product.price)}
                  {product.originalPrice && <span className="text-[16px] font-normal text-ink/55 line-through">{formatPrice(product.originalPrice)}</span>}
                </p>
                <p className="mt-1 text-[13px] text-ink/75">{stockLabel[product.stock]}</p>
                <p className="mt-6 max-w-[52ch] text-[16px] leading-relaxed text-ink/80">{product.description}</p>
                <dl className="mt-6 grid max-w-[460px] grid-cols-[120px_1fr] gap-y-2.5 border-y border-ink/10 py-5 text-[14px]" data-testid="product-specs">
                  <dt className="text-ink/75">Product code</dt><dd>{product.sku}</dd>
                  <dt className="text-ink/75">Collection</dt><dd>{product.collection}</dd>
                  {product.material && <><dt className="text-ink/75">Material</dt><dd>{product.material}</dd></>}
                  {product.colour && <><dt className="text-ink/75">Colour</dt><dd>{product.colour}</dd></>}
                  {product.dimensions && <><dt className="text-ink/75">Dimensions</dt><dd>{product.dimensions}</dd></>}
                  <dt className="text-ink/75">Style</dt><dd className="capitalize">{product.style}</dd>
                  <dt className="text-ink/75">Occasion</dt><dd className="capitalize">{product.occasion}</dd>
                  <dt className="text-ink/75">Availability</dt><dd>{stockLabel[product.stock]}{product.stockQty > 0 && product.stock !== 'made_to_order' ? ` · ${product.stockQty} in stock` : ''}</dd>
                </dl>
                {product.care && (
                  <details className="mt-4 max-w-[460px] text-[14px]">
                    <summary className="cursor-pointer py-2 font-medium">Care instructions</summary>
                    <p className="text-ink/80">{product.care}</p>
                  </details>
                )}
                <div className="mt-6 max-w-[460px] space-y-2">
                  <ProductActions product={product} imageRef={imgRef} tone="light" showDetails={false} />
                  <TryOnButton productId={product.id} onOpen={closeDetail} className="w-full border border-ink/25 hover:border-gold" label="Virtual Try-On" />
                  <AskOnWhatsApp name={product.name} sku={product.sku} />
                  {product.overlay && (
                    <button type="button" onClick={previewOnModel} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-ink/25 text-[13px] font-medium hover:border-gold">
                      <Sparkles size={15} aria-hidden="true" /> Preview on model
                    </button>
                  )}
                </div>
              </div>
            </motion.div>

            {uuidOf(product.id) && <Reviews productId={uuidOf(product.id)!} />}

            {groups.map((g) => (
              <div key={g.title} className="mt-14">
                <h2 className="font-serif text-[30px]">{g.title}</h2>
                <ul className="mt-5 grid gap-5 sm:grid-cols-3">
                  {g.items.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => openDetail(r.id)} className="group w-full text-left">
                        <div className="overflow-hidden rounded-[20px] bg-soft">
                          <SafeImage src={r.images[0]} alt="" loading="lazy" className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                        </div>
                        <p className="mt-3 flex items-center justify-between font-serif text-[20px]">
                          {r.name} <ArrowRight size={16} className="opacity-0 transition-opacity group-hover:opacity-100" />
                        </p>
                        <p className="text-[14px] text-ink/75">{categoryName(r.category)} · {formatPrice(r.price)}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** This piece alone on the model, framed on the right pose. */
function OnModelView({ product, reduced }: { product: Product; reduced: boolean }) {
  return (
    <div className="mx-auto max-w-[520px] overflow-hidden rounded-[28px] bg-night">
      <ModelStage photo={product.look} focus={product.id} reducedMotion={reduced} still fit="cover" className="aspect-[4/5] w-full" testId="detail-on-model" />
    </div>
  );
}

/** Free click-to-chat about this piece: name and product code only. */
function AskOnWhatsApp({ name, sku }: { name: string; sku: string }) {
  const site = useSiteSettings();
  const number = storeWhatsApp(site.content);
  if (!number) return null;
  return (
    <a href={chatLink(number, `Hello ${site.name}, I would like to know more about ${name} (${sku}).`)} target="_blank" rel="noreferrer"
      data-testid="product-whatsapp"
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-ink/25 text-[13px] font-medium hover:border-gold">
      <MessageCircle size={15} aria-hidden="true" /> Ask about this piece on WhatsApp
    </a>
  );
}
