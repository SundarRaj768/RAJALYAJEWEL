import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { TryOnButton } from '../tryon/TryOnButton';
import { useRef } from 'react';
import type { PointerEvent } from 'react';
import { categoryName } from '../data/catalog';
import { useShowroom } from '../state/ShowroomContext';
import { asset } from '../utils/format';
import { FavouriteButton } from './ProductActions';
import { useStore } from '../state/StoreContext';
import type { Product } from '../types';
import { PriceLine } from './PriceLine';
import { percentOff } from '../utils/price';
import { categoryGem } from '../data/categoryGem';
import { stockLine } from '../data/stockText';
import { useSiteSettings } from '../state/siteSettings';

/** A plain shop card (the first screen's grid): the photo opens the piece, the button adds it to the bag. */
function CompactCard({ product, priority }: { product: Product; priority: boolean }) {
  const { openDetail } = useShowroom();
  const { add } = useStore();
  const imgRef = useRef<HTMLImageElement>(null);
  const out = product.stock === 'out_of_stock';
  const showCount = useSiteSettings((s) => s.showStockCount);
  const line = stockLine(product, showCount);
  const g = categoryGem(product.category);
  const off = percentOff(product);
  return (
    <article className="glass-card group flex h-full flex-col" data-testid="product-card" style={{ ['--jc-solid' as string]: `${g.c}aa` }}>
      <div className="photo-tile">
        <button type="button" onClick={() => openDetail(product.id)} className="block w-full overflow-hidden" aria-label={`View ${product.name}`}>
          <img ref={imgRef} src={asset(product.images[0])} alt={product.name} loading={priority ? 'eager' : 'lazy'} decoding="async"
            className="aspect-[4/5] w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.06]" />
        </button>
        <div className="pointer-events-none absolute top-2 left-2 z-[3] flex flex-col items-start gap-1">
          {off > 0 && <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow" style={{ background: 'linear-gradient(120deg, #ad1452, #f0603d)' }}>{off}% OFF</span>}
          {product.newArrival && <span className="rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-[0.12em] text-white uppercase shadow" style={{ background: 'linear-gradient(120deg, #0b7650, #08707f)' }}>New</span>}
        </div>
        <FavouriteButton product={product} tone="light" className="icon-glass absolute top-1.5 right-1.5 z-[3]" />
      </div>
      <div className="flex flex-1 flex-col px-1.5 pt-2.5">
        <p className="text-[10.5px] font-bold tracking-[0.16em] uppercase" style={{ color: g.deep }}>{categoryName(product.category)}</p>
        <button type="button" onClick={() => openDetail(product.id)} className="mt-0.5 text-left">
          <h3 className="line-clamp-2 min-h-[2.6em] text-[14.5px] leading-snug text-ink transition-colors group-hover:text-[color:var(--hc)]" style={{ ['--hc' as string]: g.deep }}>{product.name}</h3>
        </button>
        <div className="mt-1"><PriceLine product={product} /></div>
        <p data-testid="card-stock" className={`mt-0.5 text-[12px] font-medium ${line.tone === 'out' ? 'text-[#b3261e]' : line.tone === 'low' ? 'text-[#9a5b00]' : 'text-[#0b7650]'}`}>
          {line.text}
        </p>
        <div className="flex-1" />
        <button type="button" onClick={() => add(product.id, imgRef.current)} disabled={out}
          className="btn-gold mt-3 min-h-10 w-full rounded-full text-[13px]">
          {out ? 'Out of stock' : 'Add to Bag'}
        </button>
      </div>
    </article>
  );
}

/** Product card with a subtle hover depth (tilt) and image zoom. */
export function ProductCard({ product, priority = false, compact = false }: { product: Product; priority?: boolean; compact?: boolean }) {
  if (compact) return <CompactCard product={product} priority={priority} />;
  return <TiltCard product={product} priority={priority} />;
}

function TiltCard({ product, priority }: { product: Product; priority: boolean }) {
  const { openDetail } = useShowroom();
  const { add } = useStore();
  const imgRef = useRef<HTMLImageElement>(null);
  const line = stockLine(product, useSiteSettings((s) => s.showStockCount));
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [5, -5]), { stiffness: 200, damping: 20 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-6, 6]), { stiffness: 200, damping: 20 });

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const reset = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <motion.article
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={onMove}
      onPointerLeave={reset}
      className="group relative"
      data-testid="product-card"
    >
      <div className="relative overflow-hidden rounded-[22px] bg-soft">
        <img
          ref={imgRef}
          src={asset(product.images[0])}
          alt={product.name}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="aspect-[4/5] w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.06]"
        />
        {product.newArrival && (
          <span className="absolute top-4 left-4 rounded-full bg-day/90 px-3 py-1 text-[11px] tracking-[0.18em] text-ink uppercase">New</span>
        )}
        <FavouriteButton product={product} tone="light" className="absolute top-3 right-3 bg-day/80 backdrop-blur" />
        <div className="absolute inset-x-3 bottom-3 flex translate-y-0 gap-2 opacity-100 transition-all duration-500 md:translate-y-3 md:opacity-0 md:group-focus-within:translate-y-0 md:group-focus-within:opacity-100 md:group-hover:translate-y-0 md:group-hover:opacity-100">
          <button
            type="button"
            onClick={() => add(product.id, imgRef.current)}
            disabled={product.stock === 'out_of_stock'}
            className="btn-gold min-h-11 flex-1 disabled:opacity-50"
          >
            {product.stock === 'out_of_stock' ? 'Out of stock' : 'Add to Bag'}
          </button>
          <button
            type="button"
            onClick={() => openDetail(product.id)}
            className="min-h-11 rounded-full bg-day/90 px-4 text-[13px] font-medium text-ink backdrop-blur hover:bg-day"
          >
            View Details
          </button>
          <TryOnButton productId={product.id} compact label={`Try on ${product.name}`} className="w-11 bg-day/90 text-ink backdrop-blur hover:bg-day" />
        </div>
      </div>
      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] tracking-[0.2em] text-ink/75 uppercase">{categoryName(product.category)}</p>
          <h3 className="mt-1 font-serif text-[22px] leading-tight text-ink">{product.name}</h3>
          <p className="mt-0.5 text-[12.5px] text-ink/75">{line.text}</p>
        </div>
        <div className="shrink-0 pt-5"><PriceLine product={product} /></div>
      </div>
    </motion.article>
  );
}
