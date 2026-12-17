import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { categories, categoryName, productsFor, stockLabel } from '../data/catalog';
import { ProductActions } from '../components/ProductActions';
import { TryOnButton } from '../tryon/TryOnButton';
import { ZoomImage } from '../components/ZoomImage';
import { WearButton } from '../components/WearButton';
import { wearMode } from './wear';
import { MirrorButton } from './MirrorButton';
import { useShowroom } from '../state/ShowroomContext';
import { useLook } from '../state/lookStore';
import { asset, formatPrice } from '../utils/format';
import { panelSlide, silk } from '../animations/motion';
import type { CategoryId } from '../types';

interface Props {
  category: CategoryId;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}

/** Floating product information panel for the focused collection (desktop & tablet). */
export function ProductPanel({ category, index, onIndex, onClose }: Props) {
  const list = productsFor(category);
  const product = list[Math.min(index, list.length - 1)];
  const imgRef = useRef<HTMLDivElement>(null);
  const meta = categories.find((c) => c.id === category);
  const go = (d: number) => onIndex((index + d + list.length) % list.length);
  const { wearId, setWearId } = useShowroom();
  const select = useLook((s) => s.select);

  // while a piece is shown on the model, moving to another piece shows that one instead
  useEffect(() => {
    if (!wearId || !product || wearId === product.id) return;
    if (wearMode(product)) {
      if (product.overlay) select(product);
      setWearId(product.id);
    } else setWearId(null);
  }, [product, wearId, setWearId, select]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea')) return;
      if (e.key === 'ArrowRight') onIndex((index + 1) % list.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + list.length) % list.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, list.length, onIndex]);

  if (!product) return null;

  return (
    <motion.aside
      key={category}
      variants={panelSlide}
      initial="hidden"
      animate="show"
      exit="exit"
      aria-label={`${categoryName(category)} collection`}
      className="glass-panel pointer-events-auto flex max-h-full w-[min(400px,38vw)] flex-col overflow-y-auto overscroll-contain rounded-[28px] p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">{meta?.tagline}</p>
          <h2 className="mt-1 font-serif text-[30px] leading-tight text-on-night">{meta?.name}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Back to showroom overview" className="icon-btn-dark">
          <X size={18} strokeWidth={1.6} />
        </button>
      </div>

      <div className="relative mt-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={product.id}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0, transition: silk }}
            exit={{ opacity: 0, x: -30, transition: { duration: 0.25 } }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) go(1);
              else if (info.offset.x > 60) go(-1);
            }}
          >
            <ZoomImage
              ref={imgRef}
              src={asset(product.images[0])}
              alt={product.name}
              eager
              className="aspect-[4/3] w-full rounded-[20px] bg-soft"
            />
            <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06, delayChildren: 0.15 } } }} className="mt-4">
              <motion.p variants={line} className="text-[12px] tracking-[0.2em] text-champagne uppercase">
                {categoryName(product.category)}
              </motion.p>
              <motion.h3 variants={line} className="mt-1 font-serif text-[26px] leading-tight text-on-night">
                {product.name}
              </motion.h3>
              <motion.div variants={line} className="mt-2 flex items-baseline justify-between gap-3">
                <span className="text-[20px] font-medium text-gold-light">{formatPrice(product.price)}</span>
                <span className={`text-[12.5px] ${product.stock === 'out_of_stock' ? 'text-red-300' : 'text-on-night/70'}`}>{stockLabel[product.stock]}</span>
              </motion.div>
              <motion.p variants={line} className="mt-2 text-[14px] leading-relaxed text-on-night/75">
                {product.description}
              </motion.p>
              <motion.div variants={line} className="mt-4 space-y-2">
                <ProductActions product={product} imageRef={imgRef} />
                <TryOnButton productId={product.id} className="mt-2 w-full border border-on-night/30 text-on-night hover:border-gold" />
                <WearButton product={product} className="w-full" />
                {wearId === product.id && (
                  <>
                    <p className="text-center text-[11.5px] text-on-night/75">
                      {wearMode(product) === 'look' ? 'Shown as photographed on our model. A styling reference, not a virtual try-on.' : 'Placed on our model from its try-on image. A styling preview; sizes are approximate.'}
                    </p>
                    <MirrorButton className="w-full justify-center" />
                  </>
                )}
              </motion.div>
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-4 flex items-center gap-3 border-t border-on-night/10 pt-4">
        <button type="button" onClick={() => go(-1)} aria-label="Previous piece" className="icon-btn-dark">
          <ChevronLeft size={18} strokeWidth={1.6} />
        </button>
        <ul className="flex flex-1 justify-center gap-2" aria-label="Pieces in this collection">
          {list.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onIndex(i)}
                aria-label={`Show ${p.name}`}
                aria-current={i === index}
                className={`h-11 w-11 overflow-hidden rounded-xl border transition-all duration-300 ${
                  i === index ? 'border-gold' : 'border-on-night/15 opacity-60 hover:opacity-100'
                }`}
              >
                <img src={asset(p.thumb)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => go(1)} aria-label="Next piece" className="icon-btn-dark">
          <ChevronRight size={18} strokeWidth={1.6} />
        </button>
      </div>
    </motion.aside>
  );
}

const line = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: silk } };
