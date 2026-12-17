import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { categories, featuredProducts, productsFor, stockLabel } from '../data/catalog';
import { ProductActions } from '../components/ProductActions';
import { WearButton } from '../components/WearButton';
import { asset, formatPrice } from '../utils/format';
import type { CategoryId, Product } from '../types';

interface Props {
  category: CategoryId | null;
  onIndex: (i: number) => void;
}

/** Swipeable product cards under the mobile showroom. */
export function MobileRail({ category, onIndex }: Props) {
  const list: Product[] = category ? productsFor(category) : featuredProducts;
  const scroller = useRef<HTMLUListElement>(null);
  const meta = categories.find((c) => c.id === category);

  useEffect(() => {
    scroller.current?.scrollTo({ left: 0 });
  }, [category]);

  // report which card is centred so the scene can follow
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) onIndex(Number((e.target as HTMLElement).dataset.index));
        });
      },
      { root: el, threshold: 0.6 },
    );
    el.querySelectorAll('[data-index]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [category, onIndex]);

  return (
    <div className="pt-4">
      <div className="flex items-baseline justify-between px-5">
        <h2 className="font-serif text-[26px] text-on-night">{meta ? meta.name : 'Signature pieces'}</h2>
        <span className="text-[12px] text-on-night/75">Swipe to explore</span>
      </div>
      <ul ref={scroller} className="no-scrollbar mt-3 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-6" aria-label="Products">
        {list.map((p, i) => (
          <RailCard key={p.id} product={p} index={i} />
        ))}
      </ul>
    </div>
  );
}

function RailCard({ product, index }: { product: Product; index: number }) {
  const imgRef = useRef<HTMLImageElement>(null);
  return (
    <motion.li
      data-index={index}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0, transition: { delay: index * 0.06, duration: 0.6 } }}
      className="glass-panel w-[82vw] max-w-[340px] shrink-0 snap-center rounded-[24px] p-4"
    >
      <img
        ref={imgRef}
        src={asset(product.images[0])}
        alt={product.name}
        loading={index < 2 ? 'eager' : 'lazy'}
        className="aspect-[4/3] w-full rounded-[16px] object-cover"
      />
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <h3 className="font-serif text-[22px] leading-tight text-on-night">{product.name}</h3>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="font-medium text-gold-light">{formatPrice(product.price)}</span>
        <span className="text-[12px] text-on-night/65">{stockLabel[product.stock]}</span>
      </div>
      <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-on-night/70">{product.description}</p>
      <div className="mt-3 space-y-2">
        <ProductActions product={product} imageRef={imgRef} compact />
        <WearButton product={product} className="w-full" />
      </div>
    </motion.li>
  );
}
