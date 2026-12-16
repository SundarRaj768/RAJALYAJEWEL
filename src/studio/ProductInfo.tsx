import { AnimatePresence, motion } from 'framer-motion';
import { Eye, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { categoryName, products, stockLabel } from '../data/catalog';
import { useLook } from '../state/lookStore';
import { useStore } from '../state/StoreContext';
import { useShowroom } from '../state/ShowroomContext';
import { completeTheLook } from '../utils/recommend';
import { FavouriteButton } from '../components/ProductActions';
import { SafeImage } from '../components/SafeImage';
import { formatPrice } from '../utils/format';
import type { Product } from '../types';

const line = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } } };

/** Right-hand panel: everything about the selected piece, plus "Complete the look". */
export function ProductInfo({ product, missing }: { product: Product; missing?: boolean }) {
  const { look, select, removeProduct, setProductId } = useLook();
  const { add } = useStore();
  const { openDetail } = useShowroom();
  const [qty, setQty] = useState(1);
  const imgRef = useRef<HTMLImageElement>(null);
  const worn = Object.values(look).includes(product.id);
  const out = product.stock === 'out_of_stock';
  const suggestions = completeTheLook(look, products, 3);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={product.id}
        initial="hidden"
        animate="show"
        exit={{ opacity: 0, transition: { duration: 0.15 } }}
        variants={{ show: { transition: { staggerChildren: 0.04 } } }}
        className="flex flex-col"
        data-testid="studio-info"
      >
        <motion.div variants={line} className="flex items-start gap-4">
          <SafeImage ref={imgRef} src={product.thumb} alt={product.name} className="h-24 w-24 shrink-0 rounded-[18px] bg-night object-cover" />
          <div className="min-w-0">
            <p className="text-[11px] tracking-[0.2em] text-champagne uppercase">{product.collection} · {categoryName(product.category)}</p>
            <h3 className="mt-1 font-serif text-[28px] leading-[1.05] text-on-night" data-testid="studio-product-name">{product.name}</h3>
            <p className="mt-1 text-[12px] text-on-night/60">Code {product.sku}</p>
          </div>
        </motion.div>
        <motion.div variants={line} className="mt-4 flex items-baseline gap-3">
          <span className="text-[22px] font-medium text-gold-light">{formatPrice(product.price)}</span>
          {product.originalPrice && <span className="text-[14px] text-on-night/50 line-through">{formatPrice(product.originalPrice)}</span>}
          <span className={`ml-auto text-[12.5px] ${out ? 'text-red-300' : 'text-on-night/75'}`}>
            {stockLabel[product.stock]}{product.stockQty > 0 && product.stock !== 'made_to_order' ? ` · ${product.stockQty} available` : ''}
          </span>
        </motion.div>
        <motion.p variants={line} className="mt-3 text-[14px] leading-relaxed text-on-night/75">{product.description}</motion.p>
        <motion.dl variants={line} className="mt-4 grid grid-cols-[96px_1fr] gap-y-1.5 text-[13px]">
          <dt className="text-on-night/55">Material</dt><dd className="text-on-night/90">{product.material}</dd>
          <dt className="text-on-night/55">Colour</dt><dd className="text-on-night/90">{product.colour}</dd>
          <dt className="text-on-night/55">Dimensions</dt><dd className="text-on-night/90">{product.dimensions}</dd>
        </motion.dl>

        <motion.div variants={line} className="mt-5 space-y-2">
          <button type="button" onClick={() => (worn ? removeProduct(product.id) : select(product))} aria-pressed={worn} className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-full border text-[13px] font-medium ${worn ? 'border-gold bg-gold/15 text-gold-light' : 'border-on-night/25 text-on-night hover:border-gold'}`}>
            {worn ? <><X size={15} aria-hidden="true" /> Remove from my look</> : 'Add to my look'}
          </button>
          {missing && <p className="text-[12.5px] text-red-200" role="status">The photo for this piece is missing, so it can’t be shown on the model.</p>}
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-full border border-on-night/25" role="group" aria-label="Quantity">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity" className="grid h-11 w-10 place-items-center text-on-night"><Minus size={14} /></button>
              <span className="w-6 text-center text-[14px] text-on-night" data-testid="studio-qty">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(9, q + 1))} aria-label="Increase quantity" className="grid h-11 w-10 place-items-center text-on-night"><Plus size={14} /></button>
            </div>
            <button type="button" disabled={out} onClick={() => add(product.id, imgRef.current, qty)} className="btn-gold min-h-11 flex-1 disabled:opacity-40">
              <ShoppingBag size={15} aria-hidden="true" /> {out ? 'Out of stock' : 'Add to Bag'}
            </button>
            <FavouriteButton product={product} />
          </div>
          <button type="button" onClick={() => openDetail(product.id)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-[13px] text-on-night/85 hover:text-gold-light">
            <Eye size={15} aria-hidden="true" /> View details
          </button>
        </motion.div>

        {suggestions.length > 0 && (
          <motion.div variants={line} className="mt-5 border-t border-on-night/10 pt-4">
            <p className="text-[12px] tracking-[0.2em] text-champagne uppercase">Complete the look</p>
            <ul className="mt-3 grid grid-cols-3 gap-2" data-testid="complete-the-look">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => { setProductId(s.id); select(s); }}
                    className="group w-full text-left"
                    aria-label={`Add ${s.name} to the look`}
                  >
                    <span className="block aspect-square overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-emerald),var(--color-emerald-deep))]">
                      <SafeImage src={s.thumb} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-110" />
                    </span>
                    <span className="mt-1 block truncate text-[12px] text-on-night/85">{s.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
